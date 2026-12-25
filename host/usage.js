/**
 * Incremental, read-only usage aggregation for the cost widget.
 *
 * Primary source: DSH session logs under `$DSH_HOME/sessions`. Every completed
 * `assistant/message` carries the provider-reported TokenUsage and its exact
 * provider/model route, so metering is not tied to another plugin being live.
 *
 * Historical supplement: an existing dsh-cost-meter ledger under
 * `$DSH_HOME/storages/cost-meter/ledger.json` contributes recorded spend for
 * days that have no session-log usage (for example, older deleted sessions).
 * A day with session-log usage always uses the freshly computed value, so the
 * two sources never double-count.
 *
 * Performance: per-file aggregates are cached in memory and persisted under
 * `$DSH_HOME/storages/cost-widget/cache.v1.json`. A refresh only decompresses
 * logs whose size or mtime changed; the active session log is the usual case.
 */

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import zlib from 'node:zlib';
import {
  TIME_ZONE,
  dayKeyAt,
  estimateUsageCostUsd,
  roundMoney,
  totalTokensOf,
  trailingDayKeys,
} from './cost.js';

const FALLBACK_FX_RATE = 7.2;
const SESSION_LOG_PATTERN = /^session\.v\d+\.jsonl(?:\.zstd)?$/;
const DAY_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const CACHE_VERSION = 2;
const DECODE_CONCURRENCY = 4;
const zstdDecompress = promisify(zlib.zstdDecompress);

/** Resolve `$DSH_HOME` without relying on the profile or a shell environment. */
export function dshHome() {
  if (typeof process.env.DSH_HOME === 'string' && process.env.DSH_HOME.trim() !== '') {
    return path.resolve(process.env.DSH_HOME);
  }
  return path.join(os.homedir(), '.dsh');
}

/** Recursively list session log files below `root`; missing roots are empty. */
async function listSessionFiles(root) {
  const found = [];
  async function walk(dir, depth) {
    if (depth > 6) return;
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch (error) {
      if (error && (error.code === 'ENOENT' || error.code === 'ENOTDIR')) return;
      throw error;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) await walk(full, depth + 1);
      else if (entry.isFile() && SESSION_LOG_PATTERN.test(entry.name)) found.push(full);
    }
  }
  await walk(root, 0);
  return found;
}

/** Stable route key used for per-model aggregation. */
export function modelRouteKey(provider, model) {
  return `${provider ?? ''}\u0000${model ?? ''}`;
}

/** Parse one session log's text into per-day totals with per-model totals. */
export function parseSessionLog(text) {
  const days = new Map();
  let pricedCalls = 0;
  let unpricedCalls = 0;
  let sessionId = null;

  for (const line of text.split('\n')) {
    if (line.length === 0) continue;
    let event;
    try {
      event = JSON.parse(line);
    } catch {
      continue;
    }
    if (event === null || typeof event !== 'object') continue;
    if (event.type === 'session' && typeof event.id === 'string') {
      sessionId = event.id;
      continue;
    }
    if (event.type !== 'assistant/message') continue;
    const usage = event.data?.usage;
    const time = Number(event.time);
    if (usage === undefined || usage === null || !Number.isFinite(time) || time <= 0) continue;

    const source = event.data?.message?.source;
    const provider = source?.kind === 'model' ? source.provider : '';
    const model = source?.kind === 'model' ? source.model : '';
    const costUsd = estimateUsageCostUsd(provider, model, usage, time);
    if (costUsd === null) unpricedCalls += 1;
    else pricedCalls += 1;

    const day = dayKeyAt(time);
    const tokens = totalTokensOf(usage);
    const bucket = days.get(day) ?? { costUsd: 0, calls: 0, tokens: 0, models: new Map() };
    bucket.costUsd += costUsd ?? 0;
    bucket.calls += 1;
    bucket.tokens += tokens;

    // Every route keeps its own cost/calls/tokens even when unpriced, so the
    // panel can show which models were used and which of them lack pricing.
    const key = modelRouteKey(provider, model);
    const route = bucket.models.get(key) ?? { provider, model, costUsd: 0, calls: 0, tokens: 0, priced: true };
    route.costUsd += costUsd ?? 0;
    route.calls += 1;
    route.tokens += tokens;
    if (costUsd === null) route.priced = false;
    bucket.models.set(key, route);
    days.set(day, bucket);
  }

  return { sessionId, days, pricedCalls, unpricedCalls };
}

async function decodeSessionFile(buffer, filePath) {
  const raw = filePath.endsWith('.zstd') ? await zstdDecompress(buffer) : buffer;
  return raw.toString('utf8');
}

/** Run async work over `items` with at most `limit` concurrent operations. */
async function runPool(items, limit, worker) {
  let index = 0;
  async function lane() {
    while (index < items.length) {
      const current = index;
      index += 1;
      await worker(items[current]);
    }
  }
  const lanes = [];
  for (let i = 0; i < Math.min(limit, items.length); i += 1) lanes.push(lane());
  await Promise.all(lanes);
}

/** Read the optional external ledger; returns null when absent or malformed. */
async function readLedger(filePath) {
  let stat;
  try {
    stat = await fs.stat(filePath);
  } catch {
    return null;
  }
  if (!stat.isFile() || stat.size > 64 * 1024 * 1024) return null;
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed === null || typeof parsed !== 'object' || parsed.days === null || typeof parsed.days !== 'object') {
      return null;
    }
    return { stamp: `${stat.size}:${stat.mtimeMs}`, ledger: parsed };
  } catch {
    return null;
  }
}

/**
 * Stateful aggregator. Call `snapshot()` to refresh changed logs and obtain the
 * wire payload. Cached per-file aggregates make polling cheap: only the active
 * session log is re-read between requests.
 */
export class UsageTracker {
  constructor(options = {}) {
    const home = options.dshHome ?? dshHome();
    // A caller-supplied sessions root (tests, alternate homes) keeps its cache
    // under that same home instead of the process-wide DSH_HOME.
    const cacheHome = options.cachePath !== undefined
      ? null
      : options.dshHome ?? (options.sessionsRoot !== undefined ? path.dirname(options.sessionsRoot) : home);
    this.sessionsRoot = options.sessionsRoot ?? path.join(home, 'sessions');
    this.ledgerPath = options.ledgerPath ?? path.join(home, 'storages', 'cost-meter', 'ledger.json');
    this.cachePath = options.cachePath !== undefined ? options.cachePath
      : cacheHome === null ? null : path.join(cacheHome, 'storages', 'cost-widget', 'cache.v1.json');
    this.now = options.now ?? (() => Date.now());
    this.logger = options.logger ?? console;
    this.files = new Map();
    this.ledgerCache = null;
    this.pending = null;
    this.cacheLoaded = false;
    this.dirty = false;
    this.saving = null;
    this.initialScanMs = null;
  }

  /** Refresh changed inputs; concurrent callers share one in-flight pass. */
  async refresh() {
    if (this.pending !== null) return this.pending;
    this.pending = this.#doRefresh().finally(() => { this.pending = null; });
    return this.pending;
  }

  async #loadCache() {
    if (this.cacheLoaded) return;
    this.cacheLoaded = true;
    if (this.cachePath === null) return;
    try {
      const raw = await fs.readFile(this.cachePath, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed?.version !== CACHE_VERSION || parsed.entries === null || typeof parsed.entries !== 'object') return;
      for (const [relative, entry] of Object.entries(parsed.entries)) {
        if (typeof relative !== 'string' || typeof entry?.stamp !== 'string' || !Array.isArray(entry.days)) continue;
        const days = new Map();
        let valid = true;
        for (const row of entry.days) {
          if (!Array.isArray(row) || row.length !== 4 || !DAY_KEY_PATTERN.test(row[0])) { valid = false; break; }
          const [day, costUsd, calls, tokens, modelRows] = row;
          if (![costUsd, calls, tokens].every(Number.isFinite)) { valid = false; break; }
          const models = new Map();
          for (const modelRow of Array.isArray(modelRows) ? modelRows : []) {
            if (!Array.isArray(modelRow) || modelRow.length !== 6) { valid = false; break; }
            const [provider, model, modelCostUsd, modelCalls, modelTokens, pricedFlag] = modelRow;
            if (typeof provider !== 'string' || typeof model !== 'string'
              || ![modelCostUsd, modelCalls, modelTokens].every(Number.isFinite)) { valid = false; break; }
            models.set(modelRouteKey(provider, model), {
              provider, model, costUsd: modelCostUsd, calls: modelCalls, tokens: modelTokens, priced: pricedFlag !== 0,
            });
          }
          if (!valid) break;
          days.set(day, { costUsd, calls, tokens, models });
        }
        if (!valid) continue;
        this.files.set(path.resolve(this.sessionsRoot, relative), {
          stamp: entry.stamp,
          days,
          pricedCalls: Number.isFinite(entry.pricedCalls) ? entry.pricedCalls : 0,
          unpricedCalls: Number.isFinite(entry.unpricedCalls) ? entry.unpricedCalls : 0,
          sessionId: typeof entry.sessionId === 'string' ? entry.sessionId : null,
        });
      }
    } catch {
      /* no cache yet, or it is unreadable/corrupt: rebuild from logs */
    }
  }

  #scheduleSave() {
    if (this.cachePath === null) return;
    this.dirty = true;
    if (this.saving !== null) return;
    this.saving = (async () => {
      while (this.dirty) {
        this.dirty = false;
        const entries = {};
        for (const [absolute, entry] of this.files) {
          if (entry.failed) continue;
          const relative = path.relative(this.sessionsRoot, absolute).split(path.sep).join('/');
          entries[relative] = {
            stamp: entry.stamp,
            pricedCalls: entry.pricedCalls,
            unpricedCalls: entry.unpricedCalls,
            sessionId: entry.sessionId,
            days: [...entry.days].map(([day, bucket]) => [day, bucket.costUsd, bucket.calls, bucket.tokens,
              [...(bucket.models ?? new Map())].map(([, route]) => [route.provider, route.model, route.costUsd, route.calls, route.tokens, route.priced === false ? 0 : 1])]),
          };
        }
        const payload = JSON.stringify({ version: CACHE_VERSION, entries });
        try {
          await fs.mkdir(path.dirname(this.cachePath), { recursive: true });
          const temp = `${this.cachePath}.tmp-${process.pid}`;
          await fs.writeFile(temp, payload, 'utf8');
          await fs.rename(temp, this.cachePath);
        } catch (error) {
          this.logger.warn?.(`[dsh-cost-widget] cache save failed: ${error instanceof Error ? error.message : String(error)}`);
        }
      }
    })().catch(() => {}).finally(() => { this.saving = null; });
  }

  /** Wait for any pending cache write (used by tests and graceful shutdown). */
  async flush() {
    if (this.saving !== null) await this.saving;
    if (this.dirty) {
      this.dirty = false;
      this.#scheduleSave();
      if (this.saving !== null) await this.saving;
    }
  }

  async #doRefresh() {
    const started = Date.now();
    await this.#loadCache();
    const paths = await listSessionFiles(this.sessionsRoot);
    const seen = new Set(paths);
    const jobs = [];
    const stamps = await Promise.all(paths.map(async (filePath) => {
      try {
        const stat = await fs.stat(filePath);
        if (!stat.isFile() || stat.size > 256 * 1024 * 1024) return null;
        return `${stat.size}:${stat.mtimeMs}`;
      } catch {
        return null;
      }
    }));
    for (let i = 0; i < paths.length; i += 1) {
      const filePath = paths[i];
      const stamp = stamps[i];
      if (stamp === null) continue;
      const cached = this.files.get(filePath);
      if (cached !== undefined && cached.stamp === stamp) continue;
      jobs.push({ filePath, stamp });
    }

    await runPool(jobs, DECODE_CONCURRENCY, async ({ filePath, stamp }) => {
      const previous = this.files.get(filePath);
      try {
        const buffer = await fs.readFile(filePath);
        const parsed = parseSessionLog(await decodeSessionFile(buffer, filePath));
        this.files.set(filePath, { stamp, ...parsed });
        this.dirty = true;
      } catch {
        // A log may be caught mid-append. Keep the previous good aggregate (if
        // any) and retry on the next refresh. A brand-new unreadable file is
        // skipped until its stamp changes.
        if (previous === undefined) this.files.set(filePath, { stamp, days: new Map(), pricedCalls: 0, unpricedCalls: 0, sessionId: null, failed: true });
      }
    });

    for (const key of [...this.files.keys()]) {
      if (!seen.has(key)) {
        this.files.delete(key);
        this.dirty = true;
      }
    }

    const ledgerResult = await readLedger(this.ledgerPath);
    if (ledgerResult === null) {
      this.ledgerCache = null;
    } else if (this.ledgerCache === null || this.ledgerCache.stamp !== ledgerResult.stamp) {
      this.ledgerCache = ledgerResult;
    }
    if (this.dirty) this.#scheduleSave();
    if (this.initialScanMs === null) this.initialScanMs = Date.now() - started;
  }

  /** Aggregate all cached inputs into the snapshot served to the client. */
  async snapshot() {
    await this.refresh();

    const computed = new Map();
    let pricedCalls = 0;
    let unpricedCalls = 0;
    for (const file of this.files.values()) {
      pricedCalls += file.pricedCalls ?? 0;
      unpricedCalls += file.unpricedCalls ?? 0;
      for (const [day, bucket] of file.days) {
        const target = computed.get(day) ?? { costUsd: 0, calls: 0, tokens: 0, models: new Map() };
        target.costUsd += bucket.costUsd;
        target.calls += bucket.calls;
        target.tokens += bucket.tokens;
        for (const [key, route] of bucket.models ?? []) {
          const merged = target.models.get(key) ?? {
            provider: route.provider, model: route.model, costUsd: 0, calls: 0, tokens: 0, priced: true,
          };
          merged.costUsd += route.costUsd;
          merged.calls += route.calls;
          merged.tokens += route.tokens;
          if (route.priced === false) merged.priced = false;
          target.models.set(key, merged);
        }
        computed.set(day, target);
      }
    }

    const ledger = this.ledgerCache?.ledger ?? null;
    const rawRate = Number(ledger?.config?.exchangeRate);
    const fxRate = Number.isFinite(rawRate) && rawRate > 0 && rawRate < 1000 ? rawRate : FALLBACK_FX_RATE;

    const ledgerDays = new Map();
    if (ledger !== null) {
      for (const [day, bucket] of Object.entries(ledger.days)) {
        if (!DAY_KEY_PATTERN.test(day) || bucket === null || typeof bucket !== 'object') continue;
        const costCny = Number(bucket.costCny);
        const costUsd = Number(bucket.cost);
        const value = Number.isFinite(costCny) && costCny > 0 ? costCny
          : Number.isFinite(costUsd) && costUsd > 0 ? costUsd * fxRate : 0;
        const calls = Number(bucket.calls) || 0;
        const tokens = (Number(bucket.input) || 0) + (Number(bucket.output) || 0)
          + (Number(bucket.cacheRead) || 0) + (Number(bucket.cacheWrite) || 0);
        if (value > 0 || calls > 0) ledgerDays.set(day, { costCny: value, calls, tokens });
      }
    }

    const allDays = new Map();
    const dateKeys = new Set([...computed.keys(), ...ledgerDays.keys()]);
    for (const day of dateKeys) {
      const fresh = computed.get(day);
      const recorded = ledgerDays.get(day);
      if (fresh !== undefined && fresh.calls > 0) {
        const models = [...fresh.models.entries()].map(([key, route]) => ({
          key,
          provider: route.provider,
          model: route.model,
          cost: roundMoney(route.costUsd * fxRate),
          calls: route.calls,
          tokens: route.tokens,
          priced: route.priced !== false,
        })).sort((left, right) => right.cost - left.cost || right.calls - left.calls || left.key.localeCompare(right.key));
        allDays.set(day, {
          date: day,
          cost: roundMoney(fresh.costUsd * fxRate),
          calls: fresh.calls,
          tokens: fresh.tokens,
          source: 'sessions',
          models,
        });
      } else if (recorded !== undefined) {
        allDays.set(day, {
          date: day,
          cost: roundMoney(recorded.costCny),
          calls: recorded.calls,
          tokens: recorded.tokens,
          source: 'ledger',
          models: [],
        });
      }
    }

    const now = this.now();
    const todayKey = dayKeyAt(now);
    const weekKeys = trailingDayKeys(todayKey, 7);
    const days = weekKeys.map((date) => {
      const bucket = allDays.get(date);
      return {
        date,
        cost: bucket?.cost ?? 0,
        calls: bucket?.calls ?? 0,
        tokens: bucket?.tokens ?? 0,
        source: bucket?.source ?? 'none',
        models: bucket?.models ?? [],
      };
    });

    let totalCost = 0;
    for (const bucket of allDays.values()) totalCost += bucket.cost;
    const weekTotal = days.reduce((sum, entry) => sum + entry.cost, 0);
    const todayCost = days[days.length - 1].cost;

    const computedDates = [...computed.keys()].sort();
    return {
      ok: true,
      generatedAt: now,
      timeZone: TIME_ZONE,
      currency: 'CNY',
      today: todayKey,
      todayCost: roundMoney(todayCost),
      weekTotal: roundMoney(weekTotal),
      totalCost: roundMoney(totalCost),
      days,
      coverage: {
        earliest: computedDates[0] ?? null,
        latest: computedDates[computedDates.length - 1] ?? null,
        sessionFiles: this.files.size,
        sessionCalls: [...computed.values()].reduce((sum, bucket) => sum + bucket.calls, 0),
        pricedCalls,
        unpricedCalls,
        ledgerPresent: ledger !== null,
        fxRate,
      },
    };
  }
}

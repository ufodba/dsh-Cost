import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import zlib from 'node:zlib';
import { normalizeApiBalance, normalizeBalance } from '../index.js';
import {
  dayKeyAt,
  estimateUsageCostUsd,
  isPeakAt,
  ratesFor,
  shiftDayKey,
  trailingDayKeys,
} from '../host/cost.js';
import { UsageTracker, modelRouteKey, parseSessionLog } from '../host/usage.js';

const usage = (inputTokens, outputTokens, cacheReadTokens = 0, cacheWriteTokens = 0) => ({
  inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens,
});

test('Beijing calendar day rolls over at 16:00 UTC', () => {
  assert.equal(dayKeyAt(Date.parse('2026-12-25T15:59:59Z')), '2026-12-25');
  assert.equal(dayKeyAt(Date.parse('2026-12-25T16:00:00Z')), '2026-12-26');
  assert.equal(dayKeyAt(Date.parse('2026-12-25T11:50:00+08:00')), '2026-12-25');
});

test('trailing day keys are ordered oldest to today across a month boundary', () => {
  assert.deepEqual(trailingDayKeys('2027-01-02', 5), [
    '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02',
  ]);
  assert.equal(shiftDayKey('2026-03-01', -1), '2026-02-28');
});

test('DeepSeek flash peak windows follow Beijing weekday hours', () => {
  // Friday 2026-12-25: 10:00 Beijing is peak, 12:30 is off-peak, 15:00 is peak.
  assert.equal(isPeakAt(Date.parse('2026-12-25T10:00:00+08:00')), true);
  assert.equal(isPeakAt(Date.parse('2026-12-25T12:30:00+08:00')), false);
  assert.equal(isPeakAt(Date.parse('2026-12-25T15:00:00+08:00')), true);
  assert.equal(isPeakAt(Date.parse('2026-12-25T18:30:00+08:00')), false);
  // Saturday and Sunday are off-peak all day.
  assert.equal(isPeakAt(Date.parse('2026-12-19T10:00:00+08:00')), false);
  assert.equal(isPeakAt(Date.parse('2026-12-20T15:00:00+08:00')), false);
  // National Day holiday is off-peak even on a weekday morning.
  assert.equal(isPeakAt(Date.parse('2026-10-01T10:00:00+08:00')), false);
});

test('DeepSeek flash pricing doubles at peak and includes cache reads', () => {
  const offpeakTs = Date.parse('2026-12-24T12:30:00+08:00');
  const peakTs = Date.parse('2026-12-24T15:00:00+08:00');
  const u = usage(1_000_000, 1_000_000, 1_000_000, 0);
  const off = estimateUsageCostUsd('deepseek-official', 'deepseek-flash', u, offpeakTs);
  const peak = estimateUsageCostUsd('deepseek-official', 'deepseek-v4-flash', u, peakTs);
  assert.ok(Math.abs(off - 0.753) < 1e-12, `offpeak cost ${off}`);
  assert.ok(Math.abs(peak - 1.506) < 1e-12, `peak cost ${peak}`);
  assert.ok(Math.abs((peak / 2) - off) < 1e-12);
});

test('cache writes are charged at the cache-hit rate and pro uses its own tier', () => {
  const ts = Date.parse('2026-12-24T12:30:00+08:00');
  assert.equal(ratesFor('deepseek-official', 'deepseek-v4-pro', ts).cacheMiss, 0.66);
  const u = usage(0, 0, 0, 1_000_000);
  assert.ok(Math.abs(estimateUsageCostUsd('deepseek-official', 'deepseek-flash', u, ts) - 0.003) < 1e-12);
});

test('known third-party routes are priced and unknown routes report null', () => {
  const ts = Date.parse('2026-12-24T12:30:00+08:00');
  const glm = estimateUsageCostUsd('zhipu', 'GLM-5.3', usage(1_000_000, 1_000_000, 1_000_000), ts);
  assert.ok(Math.abs(glm - 6.06) < 1e-12);
  assert.equal(estimateUsageCostUsd('shanmou', 'local-glm5.3-flash', usage(1000, 1000, 1000), ts), 0);
  assert.equal(estimateUsageCostUsd('unknown', 'mystery-model', usage(1000, 1000), ts), null);
});

test('balance normalizer sums recharge and bonus wallets per currency', () => {
  const ready = normalizeBalance({
    status: 'ready',
    value: [{ currency: 'CNY', balance: '100.50' }, { currency: 'USD', balance: '1.25' }],
    bonusWallets: [{ currency: 'CNY', balance: '5.25' }],
  });
  assert.deepEqual(ready, {
    status: 'ok', currency: 'CNY', amount: 105.75, wallets: { CNY: 105.75, USD: 1.25 }, source: 'account',
  });
  const usdOnly = normalizeBalance({ status: 'ready', value: [], bonusWallets: [{ currency: 'USD', balance: '4.00' }] });
  assert.equal(usdOnly.currency, 'USD');
  assert.equal(usdOnly.amount, 4);
  assert.deepEqual(normalizeBalance(null), { status: 'unavailable', reason: 'signed-out' });
  assert.deepEqual(normalizeBalance({ status: 'failed' }), { status: 'unavailable', reason: 'request-failed' });
});

test('official balance API payload is normalized and malformed payloads are rejected', () => {
  assert.deepEqual(normalizeApiBalance({
    is_available: true,
    balance_infos: [{ currency: 'CNY', total_balance: '637.15', granted_balance: '0.00', topped_up_balance: '637.15' }],
  }), { status: 'ok', currency: 'CNY', amount: 637.15, wallets: { CNY: 637.15 }, source: 'api-key' });
  assert.equal(normalizeApiBalance({ balance_infos: [] }), null);
  assert.equal(normalizeApiBalance(null), null);
});

test('session parser prices each completed assistant message once', () => {
  const ts = Date.parse('2026-12-25T15:00:00+08:00'); // peak
  const lines = [
    JSON.stringify({ type: 'session', version: 4, id: 's1' }),
    JSON.stringify({ type: 'assistant/attempt', time: ts - 1, data: {} }),
    JSON.stringify({
      type: 'assistant/message', time: ts,
      data: { usage: usage(1_000_000, 0), message: { source: { kind: 'model', provider: 'deepseek-official', model: 'deepseek-flash' } } },
    }),
    JSON.stringify({
      type: 'assistant/message', time: ts + 1000,
      data: { usage: usage(0, 1_000_000), message: { source: { kind: 'model', provider: 'unknown', model: 'mystery' } } },
    }),
  ].join('\n');
  const parsed = parseSessionLog(lines);
  assert.equal(parsed.sessionId, 's1');
  assert.equal(parsed.days.size, 1);
  const bucket = parsed.days.get('2026-12-25');
  assert.equal(bucket.calls, 2);
  assert.equal(bucket.tokens, 2_000_000);
  assert.ok(Math.abs(bucket.costUsd - 0.3) < 1e-12); // 1M input at peak $0.30
  assert.equal(parsed.pricedCalls, 1);
  assert.equal(parsed.unpricedCalls, 1);
  assert.equal(bucket.models.size, 2);
  const flash = bucket.models.get(modelRouteKey('deepseek-official', 'deepseek-flash'));
  assert.equal(flash.calls, 1);
  assert.equal(flash.tokens, 1_000_000);
  assert.equal(flash.priced, true);
  assert.ok(Math.abs(flash.costUsd - 0.3) < 1e-12);
  const mystery = bucket.models.get(modelRouteKey('unknown', 'mystery'));
  assert.equal(mystery.calls, 1);
  assert.equal(mystery.costUsd, 0);
  assert.equal(mystery.priced, false);
});

test('UsageTracker aggregates compressed logs, writes its cache, and prefers fresh session usage over ledger days', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'cost-widget-test-'));
  try {
    const home = path.join(root, 'home');
    const sessionDir = path.join(home, 'sessions', '--tmp--', 's1');
    await fs.mkdir(sessionDir, { recursive: true });
    const ts = Date.parse('2026-12-25T10:00:00+08:00'); // Friday peak
    const text = [
      JSON.stringify({ type: 'session', version: 4, id: 's1' }),
      JSON.stringify({
        type: 'assistant/message', time: ts,
        data: { usage: usage(1_000_000, 1_000_000), message: { source: { kind: 'model', provider: 'deepseek-official', model: 'deepseek-flash' } } },
      }),
    ].join('\n');
    await fs.writeFile(path.join(sessionDir, 'session.v4.jsonl.zstd'), zlib.zstdCompressSync(Buffer.from(text, 'utf8')));

    const ledgerDir = path.join(home, 'storages', 'cost-meter');
    await fs.mkdir(ledgerDir, { recursive: true });
    await fs.writeFile(path.join(ledgerDir, 'ledger.json'), JSON.stringify({
      config: { exchangeRate: 7 },
      days: {
        '2026-12-25': { costCny: 999, calls: 9, input: 1, output: 0, cacheRead: 0, cacheWrite: 0 },
        '2026-12-24': { costCny: 14, calls: 1, input: 10, output: 0, cacheRead: 0, cacheWrite: 0 },
        '2026-12-20': { costCny: 7, calls: 1, input: 10, output: 0, cacheRead: 0, cacheWrite: 0 },
      },
    }));

    const tracker = new UsageTracker({ sessionsRoot: path.join(home, 'sessions'), ledgerPath: path.join(ledgerDir, 'ledger.json'), now: () => ts });
    const snapshot = await tracker.snapshot();
    await tracker.flush();
    // Peak 1M in ($0.30) + 1M out ($1.20) = $1.50; converted at 7 = 10.5 CNY.
    assert.equal(snapshot.today, '2026-12-25');
    assert.ok(Math.abs(snapshot.todayCost - 10.5) < 1e-9);
    assert.ok(Math.abs(snapshot.totalCost - (10.5 + 14 + 7)) < 1e-9);
    assert.equal(snapshot.days.length, 7);
    assert.equal(snapshot.days[0].date, '2026-12-19');
    assert.equal(snapshot.days[6].date, '2026-12-25');
    assert.equal(snapshot.days.find((d) => d.date === '2026-12-24').source, 'ledger');
    assert.equal(snapshot.days.find((d) => d.date === '2026-12-20').cost, 7);
    const todayModels = snapshot.days.find((d) => d.date === '2026-12-25').models;
    assert.equal(todayModels.length, 1);
    assert.equal(todayModels[0].provider, 'deepseek-official');
    assert.equal(todayModels[0].model, 'deepseek-flash');
    assert.equal(todayModels[0].key, modelRouteKey('deepseek-official', 'deepseek-flash'));
    assert.ok(Math.abs(todayModels[0].cost - 10.5) < 1e-9);
    assert.equal(todayModels[0].calls, 1);
    assert.equal(todayModels[0].priced, true);
    assert.deepEqual(snapshot.days.find((d) => d.date === '2026-12-24').models, []);
    assert.equal(snapshot.coverage.sessionFiles, 1);
    assert.equal(snapshot.coverage.ledgerPresent, true);

    const cache = JSON.parse(await fs.readFile(tracker.cachePath, 'utf8'));
    assert.equal(cache.version, 2);
    assert.equal(Object.keys(cache.entries).length, 1);

    // A fresh tracker restores the cached aggregate (including per-model rows) without decompressing again.
    const restarted = new UsageTracker({ sessionsRoot: path.join(home, 'sessions'), ledgerPath: path.join(ledgerDir, 'ledger.json'), now: () => ts });
    const second = await restarted.snapshot();
    assert.ok(Math.abs(second.todayCost - 10.5) < 1e-9);
    const restoredModels = second.days.find((d) => d.date === '2026-12-25').models;
    assert.equal(restoredModels.length, 1);
    assert.equal(restoredModels[0].model, 'deepseek-flash');
    assert.ok(Math.abs(restoredModels[0].cost - 10.5) < 1e-9);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

/**
 * Cost widget — Host half.
 *
 * Serves `GET /cost-widget/snapshot` with two independent readings:
 *  - usage: trailing-seven-day daily spend, today's spend and cumulative spend
 *    computed from DSH session logs, with per-provider/model totals inside each
 *    day (historical recorded spend without model detail is used only for days
 *    absent from the logs);
 *  - balance: the DeepSeek platform wallet total. The model API key resolved
 *    through DSH's credential service is preferred (the wallet that pays for
 *    model calls); the optional `deepseekAccount` login wallet is the fallback,
 *    and a recent recorded ledger balance is shown as a clearly marked stale
 *    fallback when both live sources are unavailable.
 */

import { UsageTracker } from './host/usage.js';

const BALANCE_TTL_MS = 45_000;
const BALANCE_TIMEOUT_MS = 12_000;
const BALANCE_FETCH_TIMEOUT_MS = 10_000;
const PACKAGE_VERSION = '1.1.0';
const DEEPSEEK_BALANCE_URL = 'https://api.deepseek.com/user/balance';
const BALANCE_CREDENTIAL_NAMES = ['DEEPSEEK_API_KEY'];

/** The Host HTTP carrier that owns this plugin's route. */
export const inject = ['webServer'];

function sendJson(res, status, payload) {
  if (res.writableEnded) return;
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(body),
  });
  res.end(body);
}

function clientMetadata() {
  return {
    version: PACKAGE_VERSION,
    locale: 'zh-CN',
    timezoneOffsetSeconds: -new Date().getTimezoneOffset() * 60,
  };
}

/** Normalize the account service's balance outcome for the widget. */
export function normalizeBalance(result) {
  if (result === null || result === undefined) {
    return { status: 'unavailable', reason: 'signed-out' };
  }
  if (result.status !== 'ready') {
    return { status: 'unavailable', reason: 'request-failed' };
  }
  // `value` carries recharge wallets and `bonusWallets` carries granted
  // balances; sum both lists per currency so a same-currency grant counts.
  const wallets = {};
  for (const wallet of [...(Array.isArray(result.value) ? result.value : []), ...(Array.isArray(result.bonusWallets) ? result.bonusWallets : [])]) {
    if (wallet === null || typeof wallet !== 'object') continue;
    const currency = wallet.currency === 'USD' ? 'USD' : wallet.currency === 'CNY' ? 'CNY' : null;
    if (currency === null) continue;
    const amount = Number.parseFloat(String(wallet.balance ?? '').replaceAll(',', ''));
    if (!Number.isFinite(amount)) continue;
    wallets[currency] = (wallets[currency] ?? 0) + amount;
  }
  const currency = Object.prototype.hasOwnProperty.call(wallets, 'CNY') ? 'CNY'
    : Object.prototype.hasOwnProperty.call(wallets, 'USD') ? 'USD' : 'CNY';
  return {
    status: 'ok',
    currency,
    amount: wallets[currency] ?? 0,
    wallets,
    source: 'account',
  };
}

/** Normalize the official `/user/balance` payload into the widget shape. */
export function normalizeApiBalance(data) {
  const infos = Array.isArray(data?.balance_infos) ? data.balance_infos : [];
  const wallets = {};
  for (const info of infos) {
    if (info === null || typeof info !== 'object') continue;
    const currency = info.currency === 'USD' ? 'USD' : info.currency === 'CNY' ? 'CNY' : null;
    if (currency === null) continue;
    const total = Number.parseFloat(String(info.total_balance ?? ''));
    if (!Number.isFinite(total)) continue;
    wallets[currency] = (wallets[currency] ?? 0) + total;
  }
  const currency = Object.prototype.hasOwnProperty.call(wallets, 'CNY') ? 'CNY'
    : Object.prototype.hasOwnProperty.call(wallets, 'USD') ? 'USD' : null;
  if (currency === null) return null;
  return {
    status: 'ok',
    currency,
    amount: wallets[currency],
    wallets,
    source: 'api-key',
  };
}

/** Resolve the DeepSeek API key via DSH credentials, then the environment. */
async function resolveDeepSeekKey(ctx) {
  let credentials;
  try {
    credentials = typeof ctx.get === 'function' ? ctx.get('credentials') : undefined;
  } catch { /* credential service unavailable */ }
  for (const name of BALANCE_CREDENTIAL_NAMES) {
    if (credentials !== undefined && credentials !== null && typeof credentials.resolve === 'function') {
      try {
        const hit = await credentials.resolve(name);
        if (typeof hit?.value === 'string' && hit.value.trim() !== '') return hit.value.trim();
      } catch { /* fall through to environment */ }
    }
    const ambient = String(process.env[name] ?? '').trim();
    if (ambient !== '') return ambient;
  }
  return null;
}

/** Query DeepSeek's official balance endpoint with the resolved model key. */
async function fetchApiBalance(apiKey) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), BALANCE_FETCH_TIMEOUT_MS);
  if (typeof timer.unref === 'function') timer.unref();
  try {
    const response = await fetch(DEEPSEEK_BALANCE_URL, {
      method: 'GET',
      redirect: 'error',
      headers: { authorization: `Bearer ${apiKey}`, accept: 'application/json' },
      signal: controller.signal,
    });
    if (!response.ok) {
      try { await response.body?.cancel?.(); } catch { /* ignore */ }
      throw new Error(`DeepSeek balance API returned HTTP ${response.status}`);
    }
    const data = await response.json();
    const balance = normalizeApiBalance(data);
    if (balance === null) throw new Error('DeepSeek balance API returned no usable balance_infos');
    return balance;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Create the route handler with a small balance cache. Exported for testing.
 */
export function createSnapshotHandler(ctx, tracker) {
  const logger = {
    warn: (...args) => {
      try {
        if (typeof ctx.logger?.warn === 'function') ctx.logger.warn(...args);
        else console.warn(...args);
      } catch { /* logging must never break the route */ }
    },
  };

  let balanceCache = null;
  let balancePending = null;

  async function readBalance(force) {
    const now = Date.now();
    if (!force && balanceCache !== null && now - balanceCache.at < BALANCE_TTL_MS) {
      return { ...balanceCache.value, cached: true, fetchedAt: balanceCache.at };
    }
    if (balancePending !== null) return balancePending;
    balancePending = (async () => {
      let value;
      let liveReason = null;

      // 1. Model API key wallet: the account that actually pays for model calls.
      let apiKey = null;
      try {
        apiKey = await resolveDeepSeekKey(ctx);
      } catch { /* treated as no key */ }
      if (apiKey !== null) {
        try {
          value = await fetchApiBalance(apiKey);
        } catch (error) {
          liveReason = 'request-failed';
          logger.warn(`[dsh-cost-widget] API-key balance read failed: ${error?.name === 'AbortError' ? 'timeout' : (error instanceof Error ? error.message : String(error))}`);
        }
      }

      // 2. DSH signed-in account wallet.
      if (value?.status !== 'ok') {
        let timer = null;
        try {
          const account = typeof ctx.get === 'function' ? ctx.get('deepseekAccount') : undefined;
          if (account !== undefined && account !== null && typeof account.getBalance === 'function') {
            const result = await Promise.race([
              account.getBalance(clientMetadata()),
              new Promise((resolve) => {
                timer = setTimeout(() => resolve(Symbol.for('cost-widget.balance-timeout')), BALANCE_TIMEOUT_MS);
                if (typeof timer.unref === 'function') timer.unref();
              }),
            ]);
            if (typeof result === 'symbol') {
              liveReason = 'timeout';
            } else if (result === null || result === undefined) {
              liveReason ??= 'signed-out';
            } else {
              const accountBalance = normalizeBalance(result);
              if (accountBalance.status === 'ok') value = accountBalance;
              else liveReason = accountBalance.reason;
            }
          } else if (liveReason === null) {
            liveReason = apiKey === null ? 'signed-out' : 'service-unavailable';
          }
        } catch (error) {
          liveReason = 'request-failed';
          logger.warn(`[dsh-cost-widget] account balance read failed: ${error instanceof Error ? error.message : String(error)}`);
        } finally {
          if (timer !== null) clearTimeout(timer);
        }
      }

      // 3. Last recorded platform balance, only when no live source is usable.
      if (value?.status !== 'ok') {
        // The warm-up may still be loading the optional ledger on the very
        // first request; waiting here reuses the same in-flight refresh.
        if (tracker.ledgerCache === null) {
          try { await tracker.refresh(); } catch { /* no ledger fallback */ }
        }
        const recorded = tracker.ledgerCache?.ledger?.balanceRef;
        const amount = Number(recorded?.total);
        const recordedCurrency = recorded?.currency === 'USD' ? 'USD' : recorded?.currency === 'CNY' ? 'CNY' : null;
        if (Number.isFinite(amount) && recordedCurrency !== null) {
          value = {
            status: 'ok',
            currency: recordedCurrency,
            amount,
            wallets: { [recordedCurrency]: amount },
            source: 'ledger-snapshot',
            stale: true,
            asOf: Number(recorded.at) || null,
          };
        } else {
          value = { status: 'unavailable', reason: liveReason ?? 'signed-out' };
        }
      }

      balanceCache = { at: Date.now(), value };
      return { ...value, cached: false, fetchedAt: balanceCache.at };
    })().finally(() => { balancePending = null; });
    return balancePending;
  }

  return async function handleSnapshot(req, res) {
    try {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.setHeader?.('allow', 'GET, HEAD');
        sendJson(res, 405, { ok: false, error: 'method-not-allowed' });
        return;
      }
      let force = false;
      try {
        const url = new URL(req.url ?? '/cost-widget/snapshot', 'http://localhost');
        force = url.searchParams.get('force') === '1';
      } catch { /* ignore malformed query */ }

      const [usageResult, balance] = await Promise.all([
        tracker.snapshot().then((value) => ({ ok: true, value }), (error) => ({ ok: false, error })),
        readBalance(force),
      ]);
      if (!usageResult.ok) {
        logger.warn(`[dsh-cost-widget] usage snapshot failed: ${usageResult.error instanceof Error ? usageResult.error.message : String(usageResult.error)}`);
        sendJson(res, 503, { ok: false, error: 'usage-unavailable' });
        return;
      }
      sendJson(res, 200, {
        ...usageResult.value,
        balance,
        serverTime: Date.now(),
      });
    } catch (error) {
      logger.warn(`[dsh-cost-widget] snapshot failed: ${error instanceof Error ? error.message : String(error)}`);
      sendJson(res, 500, { ok: false, error: 'snapshot-failed' });
    }
  };
}

/**
 * Register the snapshot route and start warming the usage cache at activation.
 */
export function apply(ctx) {
  const tracker = new UsageTracker({
    logger: {
      warn: (...args) => {
        try {
          if (typeof ctx.logger?.warn === 'function') ctx.logger.warn(...args);
          else console.warn(...args);
        } catch { /* ignore */ }
      },
    },
  });
  const handler = createSnapshotHandler(ctx, tracker);

  ctx.effect(
    () => ctx.webServer.register({
      kind: 'exact',
      path: '/cost-widget/snapshot',
      handler,
    }),
    'cost-widget: snapshot route',
  );

  // Warm the aggregate in the background so the first sidebar paint usually
  // finds a ready snapshot. Failures are logged and retried by the next poll.
  try {
    tracker.refresh().catch((error) => {
      try {
        ctx.logger?.warn?.(`[dsh-cost-widget] warm-up failed: ${error instanceof Error ? error.message : String(error)}`);
      } catch { /* ignore */ }
    });
  } catch { /* ignore */ }
}

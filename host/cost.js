/**
 * Pure pricing helpers for the cost widget.
 *
 * All rates are USD per 1M tokens, mirroring the vendor price catalog used by
 * the running profile, and are converted to CNY with the profile exchange
 * rate at aggregation time. DeepSeek official routes follow the published
 * peak/off-peak schedule; aggregator (reseller) routes that serve the same
 * model IDs use the same token rates.
 */

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
const BEIJING_OFFSET_MS = 8 * HOUR_MS;

/** UTC+8 has no DST, so a fixed offset gives a stable Beijing calendar day. */
export const TIME_ZONE = 'Asia/Shanghai';

/** Public holidays in the Beijing calendar that bill at the off-peak rate. */
const OFF_PEAK_HOLIDAYS = new Set([
  '2026-09-25', '2026-09-26', '2026-09-27',
  '2026-10-01', '2026-10-02', '2026-10-03', '2026-10-04',
  '2026-10-05', '2026-10-06', '2026-10-07',
]);

/** Start timestamp (ms) of the Beijing calendar day containing `ms`. */
export function startOfBeijingDay(ms) {
  return Math.floor((ms + BEIJING_OFFSET_MS) / DAY_MS) * DAY_MS - BEIJING_OFFSET_MS;
}

/** Beijing calendar day key, `YYYY-MM-DD`. */
export function dayKeyAt(ms) {
  return new Date(ms + BEIJING_OFFSET_MS).toISOString().slice(0, 10);
}

/** Shift a Beijing day key by a whole number of days. */
export function shiftDayKey(dayKey, offset) {
  const start = Date.parse(`${dayKey}T00:00:00+08:00`);
  return dayKeyAt(start + offset * DAY_MS);
}

/** Trailing `count` Beijing day keys ending with `todayKey`, oldest first. */
export function trailingDayKeys(todayKey, count) {
  const keys = [];
  for (let i = count - 1; i >= 0; i -= 1) keys.push(shiftDayKey(todayKey, -i));
  return keys;
}

/**
 * Whether `ms` falls inside DeepSeek's weekday peak window.
 * Beijing 09:00-12:00 and 14:00-18:00 map to UTC 01:00-04:00 and 06:00-10:00.
 * Weekends and the listed public holidays are off-peak all day.
 */
export function isPeakAt(ms) {
  if (!Number.isFinite(ms)) return false;
  if (ms < Date.parse('2026-08-22T16:00:00Z')) return false;
  const dayIndex = Math.floor((ms + BEIJING_OFFSET_MS) / DAY_MS);
  const weekday = (dayIndex + 4) % 7;
  if (weekday === 0 || weekday === 6) return false;
  if (OFF_PEAK_HOLIDAYS.has(dayKeyAt(ms))) return false;
  const hour = new Date(ms).getUTCHours();
  return (hour >= 1 && hour < 4) || (hour >= 6 && hour < 10);
}

const FLASH_OFF_PEAK = Object.freeze({ cacheHit: 0.003, cacheMiss: 0.15, output: 0.6 });
const FLASH_PEAK = Object.freeze({ cacheHit: 0.006, cacheMiss: 0.3, output: 1.2 });
const PRO_OFF_PEAK = Object.freeze({ cacheHit: 0.022, cacheMiss: 0.66, output: 1.98 });
const PRO_PEAK = Object.freeze({ cacheHit: 0.044, cacheMiss: 1.32, output: 3.96 });

const ZERO_RATES = Object.freeze({ cacheHit: 0, cacheMiss: 0, output: 0 });

const FLAT_RATES = Object.freeze({
  'zhipu:glm-5.3': { cacheHit: 0.26, cacheMiss: 1.4, output: 4.4 },
  'zhipu:glm-5.3-flash': { cacheHit: 0.03, cacheMiss: 0.15, output: 0.5 },
});

/**
 * Resolve the USD-per-1M-token rates for one provider/model pair at time `ms`.
 * Returns `null` for an unknown paid route so callers can report it as unpriced.
 */
export function ratesFor(provider, model, ms) {
  const p = String(provider ?? '').toLowerCase();
  const m = String(model ?? '').toLowerCase();
  if (m === '') return null;

  // Internal Shanmou routes are metered but not charged by this profile.
  if (p === 'shanmou') return ZERO_RATES;

  if (p === 'zhipu' || p === 'z-ai') {
    if (m === 'glm-5.3-flash' || m === 'glm-5.3-flashx') return FLAT_RATES['zhipu:glm-5.3-flash'];
    if (m === 'glm-5.3') return FLAT_RATES['zhipu:glm-5.3'];
  }

  // DeepSeek official and reseller routes serving the same public model IDs.
  if (m.includes('deepseek')) {
    const peak = isPeakAt(ms);
    if (m === 'deepseek-v4-pro' || m === 'deepseek-reasoner') {
      return peak ? PRO_PEAK : PRO_OFF_PEAK;
    }
    return peak ? FLASH_PEAK : FLASH_OFF_PEAK;
  }

  return null;
}

/** Cost in USD for one usage record; `null` when the route is unpriced. */
export function estimateUsageCostUsd(provider, model, usage, ms) {
  const rates = ratesFor(provider, model, ms);
  if (rates === null) return null;
  const input = Number(usage?.inputTokens) || 0;
  const output = Number(usage?.outputTokens) || 0;
  const cacheRead = Number(usage?.cacheReadTokens) || 0;
  const cacheWrite = Number(usage?.cacheWriteTokens) || 0;
  const cost = (
    input * rates.cacheMiss
    + output * rates.output
    + cacheRead * rates.cacheHit
    + cacheWrite * rates.cacheHit
  ) / 1_000_000;
  return Number.isFinite(cost) && cost > 0 ? cost : 0;
}

/** Total tokens represented by one provider usage record. */
export function totalTokensOf(usage) {
  const input = Number(usage?.inputTokens) || 0;
  const output = Number(usage?.outputTokens) || 0;
  const cacheRead = Number(usage?.cacheReadTokens) || 0;
  const cacheWrite = Number(usage?.cacheWriteTokens) || 0;
  return input + output + cacheRead + cacheWrite;
}

/** Round a money value to nano-CNY precision for stable JSON output. */
export function roundMoney(value) {
  return Math.round((Number(value) || 0) * 1e9) / 1e9;
}

export const __testing = { FLASH_OFF_PEAK, FLASH_PEAK, PRO_OFF_PEAK, PRO_PEAK, ZERO_RATES, FLAT_RATES };

# Cost widget

Shows two cost readings beside Settings at the bottom-left of the DSH sidebar. Click the card to open a spending breakdown.

## Features

- **Balance**: resolves the model route's `DEEPSEEK_API_KEY` through DSH credentials (or the environment variable of the same name) and queries the official `https://api.deepseek.com/user/balance` endpoint, showing the total balance of the DeepSeek platform account that actually pays for model calls (`total_balance`, summed per currency; CNY is preferred and `$` is used when only USD exists). If that key is unavailable, the wallet of the DSH signed-in DeepSeek account is used instead. When neither live source is usable, a recent balance snapshot from the local `dsh-cost-meter` ledger is shown with a tooltip marking it as the last recorded value; otherwise `--` is shown with the reason.
- **Today**: estimated model spend for the current Beijing calendar day, across all completed model calls.
- **Per-model breakdown**: a model distribution card in the panel switches between Today and the last 7 days. Each model gets a stable color marker, display name, provider, call count, cost and share, plus a segmented share bar. Every row of the seven-day list also carries its own stacked per-model bar and colored cost chips (for example `V4 Flash ¥25.82` and `Flash ¥19.01`); colors are ranked by trailing-week cost and stay consistent between the weekly distribution and daily rows. Ledger-only historical spend with no session detail is listed separately as "Historical ledger"; unpriced models are still listed and marked "Unpriced".
- **Click for details**: the panel header area shows cumulative spend and the account balance, followed by today's spend, the trailing seven-day total, the model breakdown, and a seven-day daily list with amounts and proportional segmented bars. Today's row is highlighted with the theme accent. When the balance is a stale snapshot or unavailable, the panel shows the concrete reason or snapshot time in a warning tone instead of relying on a hover tooltip alone.
- **Automatic refresh**: silently every 15 seconds; opening the panel or returning to the window triggers a normal refresh (costs are current; the balance may hit its 45-second cache); Refresh aborts any in-flight background request and forces both balance and cost to reload. Client requests time out after 45 seconds, and retry/refresh show a visible busy state.
- **Chinese and English UI**: follows the host language. In the expanded sidebar (default) the card uses `flex: 1 1 100%; width: 100%` to fill the parent `footerActions` container and shows a single line `Balance … Today …` with a chevron, no stacked two-row layout; measured in the live sidebar, the trigger and parent are both 264px wide and 36px tall with no horizontal overflow. In the collapsed rail the trigger still fills its slot and keeps both values as two compact rows (`B`/`T`, `k` above 10,000); clicking either form opens the full panel with exact amounts. Unavailable or stale balances carry a warning-colored marker in both layouts, and the title and accessible label explain the state.

## Data sources and calculation

- **Model spend**: reads every completed `assistant/message` event with `usage` from session logs under `$DSH_HOME/sessions` (including subagent sessions). Each call is priced at its event time using its provider/model and reported input, cache-read, cache-write and output tokens. `reasoningTokens` is already part of output and is not charged twice. Each calendar day is also accumulated per `provider + model` route (cost, calls, tokens); the snapshot exposes these as `days[].models[]` with `key / provider / model / cost / calls / tokens / priced`, sorted by cost. The client aggregates the seven day buckets into the model distribution.
- **Rates** (USD per 1M tokens):
  - DeepSeek Flash family (`deepseek-flash`, `deepseek-v4-flash`, and reseller routes for the same IDs): off-peak cache hit `$0.003`, cache miss `$0.15`, output `$0.6`; peak is double.
  - Peak is Beijing time on weekdays 09:00–12:00 and 14:00–18:00. Weekends and public holidays are off-peak all day. `deepseek-v4-pro` / `deepseek-reasoner` use the Pro tier.
  - Zhipu `GLM-5.3`: `$1.4 / $0.26 / $4.4` (input / cached input / output); `GLM-5.3-flash`: `$0.15 / $0.03 / $0.5`.
  - Internal Shanmou (`shanmou`) routes are not charged in this profile and contribute zero cost.
  - Other unrecognized models still count calls and tokens, but contribute zero cost; their count is reported as `coverage.unpricedCalls`.
- **Currency conversion**: when `$DSH_HOME/storages/cost-meter/ledger.json` exists, its `config.exchangeRate` (currently 6.6791) converts USD estimates to CNY; otherwise 7.2 is used. Amounts are estimates; the DeepSeek platform bill is authoritative.
- **Historical supplement**: recorded days in that optional ledger that have no session-log usage (for example, older deleted sessions) contribute to cumulative spend and the corresponding weekly rows. A day with session-log usage always uses the freshly computed value, so the two sources never double-count.
- **Account balance**: the official API wallet is queried first; on a missing/failed API key the host `deepseekAccount.getBalance` login wallet is used. The result is cached for 45 seconds (manual Refresh bypasses the cache); the official API timeout is 10 seconds and the account service timeout is 12 seconds. The key is sent only to `api.deepseek.com` in the request header and is never logged or written to the snapshot or cache. An unavailable balance never hides cost data.

## Local state and permissions

- Read-only access to session logs and the optional cost-meter ledger; other plugins' data is never modified.
- Writes only its own aggregate cache at `$DSH_HOME/storages/cost-widget/cache.v1.json` (current schema version `2`), keyed by each session log's size and mtime and holding per-day, per-model totals, so polling does not repeatedly decompress history. Upgrading from the old layout rebuilds the cache once (a few seconds to about a dozen) and then resumes incremental reads.
- The only outbound network request is `https://api.deepseek.com/user/balance` when reading the balance; no other data is saved or uploaded.
- Serves only the same-origin `GET /cost-widget/snapshot` endpoint on the local DSH host.

## Known limitations

- Local estimates based on published prices and provider-reported tokens, not a platform invoice. Unknown models, reseller discounts, subscription plans or vendor price changes can differ from actual charges.
- The first calculation decompresses historical session logs and can take several seconds; the widget shows `--` until ready, then uses the warm cache on later polls and restarts.
- Only completed calls that carry `assistant/message.usage` are counted; attempts that never produced an assistant message are excluded.
- Calendar days, peak windows, the daily breakdown and the Updated clock all use Asia/Shanghai (UTC+8), independent of the browser timezone. Compact rail amounts are an at-a-glance summary only; the expanded card and panel carry exact amounts.
- Unpriced calls still count toward calls and tokens but contribute zero cost; the panel footer notes how many unpriced calls were seen, if any.
- Displayed cents of model rows and daily chips use largest-remainder allocation, so the model amounts add up exactly to the displayed daily / range total.
- Model distribution and daily chips depend on session logs. Ledger-only historical days have no model detail: their amount is grouped under "Historical ledger" in the distribution and each such daily row is marked "Historical record, no model breakdown". Models are separated by `provider + model` route and display names are prettified (for example `deepseek-v4-flash` → `DeepSeek V4 Flash`); the same model name under different providers remains separate.

## Troubleshooting

If values stop updating, click Refresh in the panel. If they remain wrong, delete `$DSH_HOME/storages/cost-widget/cache.v1.json` and reopen the panel to rebuild the cache.

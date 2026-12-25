# dsh-Cost — DeepSeek Harness (DSH) Cost Widget Plugin

**English** | [简体中文](README.md)

[ufodba/dsh-Cost](https://github.com/ufodba/dsh-Cost) · **v1.1.0** · **MIT License**

`dsh-Cost` (package name `@local/dsh-cost-widget`) is a free, open-source **DeepSeek Harness (DSH) plugin** and sidebar cost widget. It shows your **DeepSeek account balance** and **today's model spend** in one full-width line at the bottom-left of the DSH sidebar. Click it to open a spending dashboard with cumulative cost, a **per-model cost breakdown** for today and the last 7 days, and a **seven-day daily usage history with model-level cost chips**.

If you are searching for a **DSH plugin**, **DeepSeek Harness plugin**, **DeepSeek balance monitor**, **DeepSeek API cost tracker**, **token usage monitor**, **LLM cost tracker**, multi-model spending dashboard, or a lightweight sidebar expense widget, this project is built for that.

## Preview

![Cost widget preview: spending overview, account balance, model breakdown and seven-day daily usage with per-model cost chips](https://cdn.jsdelivr.net/gh/ufodba/dsh-Cost@main/docs/assets/cost-widget-preview.png)

<p align="center"><sub>Spending overview panel and the single-line sidebar cost strip · <a href="https://cdn.jsdelivr.net/gh/ufodba/dsh-Cost@main/docs/assets/cost-widget.png">Open full-size screenshot</a></sub></p>

## Features

- **Always-visible account balance**: resolves `DEEPSEEK_API_KEY` through DSH credentials (or the environment) and queries DeepSeek's official `https://api.deepseek.com/user/balance` endpoint. Falls back to the DSH signed-in account wallet or the last recorded balance snapshot with a clearly marked status.
- **Today's estimated model spend**: totals every completed model call for the current Beijing calendar day.
- **Per-model cost tracking**: aggregates cost, calls and tokens per `provider + model` route. The **Model breakdown** card switches between **Today** and **Last 7 days**, showing each model's pretty name, provider, call count, cost, share and color-coded share bar. Every daily row also shows colored model cost chips and a stacked bar, so `DeepSeek V4 Flash`, `DeepSeek Flash`, `DeepSeek V4 Pro`, `GLM-5.3` and other routes are easy to tell apart.
- **Seven-day daily usage**: one row per day with cost, relative bar, model details and today highlight. Session-log detail and ledger-only historical records are distinguished.
- **Single-line, full-width sidebar strip**: in the expanded default sidebar the trigger fills its parent region (measured 264 × 36px) and shows `Balance … Today …` on one line with no overflow. In the collapsed rail it keeps both values as compact rows.
- **Modern theme-aware UI**: gradient summary card, balance pill, segmented range switch, model color dots, stacked bars and icon refresh; all colors come from verified DSH theme tokens and adapt to light and dark themes. Chinese and English UI included.
- **Local-first and incremental**: reads DSH session logs on your machine, caches per-day/per-model totals keyed by file size and mtime, and only refreshes changed logs. Usage is never uploaded; the only outbound request is the official DeepSeek balance lookup.
- **No extra billing plugin required**: does not require `dsh-cost-meter` or `dsh-budget` to be enabled, and imports no third-party UI framework.

## Who is it for?

- DSH users who want to see their **DeepSeek balance and today's API spend at the bottom-left of the sidebar**.
- Developers mixing `deepseek-flash`, `deepseek-v4-flash`, Pro/Reasoner or third-party models such as GLM-5.3 who need to know **which model is costing the most**.
- Users who want a **seven-day daily token cost trend** without manually reading session logs.
- People running many sessions and subagents in DSH who want a low-noise local cost dashboard.
- Users who prefer a Chinese interface with local computation.

## Installation

Requirements: **DeepSeek Harness (DSH) Desktop** (verified on `0.3.0-rc.5`) and Node.js 22+.

```bash
git clone https://github.com/ufodba/dsh-Cost.git
```

Install the cloned directory as a local bundle in the current DSH profile:

1. Open DSH Plugin Manager → **Plugins → Add plugin**, choose the cloned directory, or call `plugin_manager` action `install_bundle` with the absolute local path.
2. Make sure `@local/dsh-cost-widget` is enabled. The cost strip appears automatically at the sidebar footer; no restart and no other billing plugin is required.
3. To update, run `git pull`, then re-enable the plugin in Plugin Manager (or restart DSH) to load the new files.

See [docs/DETAIL.md](docs/DETAIL.md) for implementation, pricing rules and limitations. Chinese documentation: [docs/DETAIL.zh.md](docs/DETAIL.zh.md).

## FAQ

### What is dsh-Cost?

It is an open-source third-party **DeepSeek Harness (DSH) plugin**. It renders a cost widget through the `sidebar.footer.action` slot, serves an aggregated snapshot from a local Host route, and never modifies DSH itself.

### Which account balance is shown?

It prefers the `DEEPSEEK_API_KEY` from DSH credentials (or the environment), which is the DeepSeek platform wallet that pays for model calls. If that key is unavailable it falls back to the signed-in DSH DeepSeek account wallet and then to a clearly marked last recorded snapshot.

### Is the spend official billing?

No. It is a local estimate. Each completed `assistant/message` event in DSH session logs provides input, cache-read, cache-write and output token usage; the plugin prices each event by model, peak/off-peak time and the configured exchange rate. Actual DeepSeek invoices can differ due to discounts, plans or price changes.

### Which models are supported?

Routes are separated by `provider + model`. Built-in pricing covers the DeepSeek Flash family, V4 Pro / Reasoner, Zhipu GLM-5.3 / GLM-5.3 Flash, and zero-cost Shanmou internal routes. Unknown models still count calls and tokens, are shown as unpriced with zero estimated cost, and ledger-only historical days are grouped as “Historical ledger”.

### Do I need dsh-cost-meter or dsh-budget?

No. dsh-Cost computes session-log usage, queries the balance and maintains its own cache. If a local `dsh-cost-meter` ledger happens to exist, only its exchange rate and missing historical days are used as a supplement; there is no runtime dependency and no double counting.

### Why does it show `--` on first open?

The first pass decompresses and aggregates historical DSH session logs, which can take a few seconds to about a dozen. It then appears automatically and refreshes every 15 seconds using incremental reads. You can also click Refresh to force a balance and cost update.

### Does it upload my usage or API key?

No usage is uploaded. The only outbound request is `https://api.deepseek.com/user/balance` with the API key in the request header. The key is never logged or written to the snapshot or cache. Local aggregate cache lives at `$DSH_HOME/storages/cost-widget/cache.v1.json`.

### Which platforms were tested?

Verified on **DSH Desktop 0.3.0-rc.5 on Windows** with light/dark theme tokens and Chinese/English copy. macOS and Linux have not been separately tested.

## Data sources and calculation

- **Primary source**: `session.v*.jsonl` / `.jsonl.zstd` logs under `$DSH_HOME/sessions`, including subagent sessions. Every completed `assistant/message` is priced at event time from its provider/model and reported tokens; `reasoningTokens` is part of output and is not charged twice.
- **Historical supplement**: optional `$DSH_HOME/storages/cost-meter/ledger.json` contributes recorded spend only for days with no session-log usage, so the two sources never double-count.
- **Balance**: official balance API first, then `deepseekAccount.getBalance`, then ledger snapshot; cached for 45 seconds, bypassed by manual Refresh.
- **Timezone**: calendar days, peak windows, daily breakdown and Updated clock all use Asia/Shanghai (UTC+8).

Full rates, peak schedule, cache layout and limitations are in [docs/DETAIL.md](docs/DETAIL.md).

## Project layout

| Path | Purpose |
| --- | --- |
| `index.js` | Host entry: `/cost-widget/snapshot` route, balance lookup and cache |
| `client.js` | Client: full-width cost strip, dashboard, model breakdown, daily usage, refresh and theme styles |
| `host/cost.js` | Model rates, peak windows, Beijing day boundaries and cost calculation |
| `host/usage.js` | Incremental session-log aggregation per day and per model, ledger supplement, versioned cache |
| `cordis.patch.yml` | DSH plugin bundle configuration |
| `locale/*.json` | Plugin Manager title, description and docs entry in Chinese and English |
| `icon.svg` | Plugin icon |
| `test/cost.test.mjs` | Pricing, day boundary, balance normalization, model aggregation and cache restore tests |
| `docs/assets/cost-widget-preview.png` | Half-size README preview (329 × 738) |
| `docs/assets/cost-widget.png` | Original full-size screenshot (658 × 1477) |

## Development and verification

```bash
node --check client.js
node --check index.js
node --test test/cost.test.mjs
```

**10/10 tests pass**, covering peak/off-peak pricing, Beijing calendar boundaries, balance normalization, session parsing, per-model aggregation, unpriced markers, and cache write/restore. Verified in a live DSH Desktop runtime: the trigger and parent container are both 264 × 36px with no horizontal overflow, and the 372 × 797px panel renders the model breakdown and seven-day model chips.

## Links

- Repository: [https://github.com/ufodba/dsh-Cost](https://github.com/ufodba/dsh-Cost)
- Chinese README: [README.md](README.md)
- English details: [docs/DETAIL.md](docs/DETAIL.md)
- Chinese details: [docs/DETAIL.zh.md](docs/DETAIL.zh.md)
- Issues: [GitHub Issues](https://github.com/ufodba/dsh-Cost/issues)

## License

[MIT License](LICENSE) © 2026 ufodba

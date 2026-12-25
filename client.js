/**
 * Cost widget — Client half.
 *
 * Adds a single-line, full-width spending strip to `sidebar.footer.action`
 * beside Settings at the sidebar foot. Clicking opens an anchored dashboard
 * with cumulative spend, balance, per-model distribution (today / last 7 days)
 * and a seven-day daily breakdown whose rows carry per-model chips and stacked
 * bars. Copy goes through the Client locale service; every color comes from a
 * verified host theme token and no third-party UI dependency is imported.
 */

window.__ModuleLoader__.load({
  id: '@local/dsh-cost-widget',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } = React;

    let ReactDOM = null;
    try { ReactDOM = require('react-dom'); } catch { /* portal is optional until opened */ }
    const createPortal = ReactDOM?.createPortal || ReactDOM?.default?.createPortal;

    const NS = 'costWidget';
    const SNAPSHOT_PATH = '/cost-widget/snapshot';
    const POLL_MS = 15000;
    const FETCH_TIMEOUT_MS = 45000;
    const PANEL_WIDTH = 372;
    const SYMBOLS = { CNY: '¥', USD: '$' };
    const TONE_COUNT = 6;

    const zh = {
      'trigger.balance': '余额',
      'trigger.today': '今日',
      'trigger.aria': '查看模型费用：账号余额 {balance}，今日已用 {today}',
      'trigger.loading': '正在统计费用…',
      'trigger.open': '点击查看总费用、模型分布和近 7 天每日使用情况',
      'trigger.icon': '查看模型费用',
      'panel.title': '费用概览',
      'panel.subtitle': '模型用量与支出',
      'panel.close': '关闭费用面板',
      'total.label': '累计总费用',
      'today.label': '今日已用',
      'weekTotal.label': '近 7 天合计',
      'week.title': '近 7 天每日使用',
      'week.caption': '按北京时间自然日',
      'week.empty': '近 7 天暂无模型用量',
      'day.today': '今天',
      'day.noModelDetail': '历史记录，无模型明细',
      'weekday.0': '周日',
      'weekday.1': '周一',
      'weekday.2': '周二',
      'weekday.3': '周三',
      'weekday.4': '周四',
      'weekday.5': '周五',
      'weekday.6': '周六',
      'model.title': '模型分布',
      'model.empty': '暂无模型明细',
      'model.historical': '历史账本记录',
      'model.noBreakdown': '无模型明细',
      'model.unknown': '未知模型',
      'model.unpriced': '未定价',
      'model.callsUnit': '次',
      'model.row.aria': '{name}，金额 {amount}，占比 {share}',
      'model.barAria': '{scope}各模型费用占比',
      'scope.today': '今日',
      'scope.week': '近 7 天',
      'scope.aria': '模型分布的统计范围',
      'provider.deepseekOfficial': 'DeepSeek 官方',
      'provider.zhipu': '智谱',
      'provider.shanmou': '善谋',
      'list.sep': '、',
      'refresh.label': '刷新',
      'refresh.aria': '刷新余额与费用数据',
      'refresh.busy': '刷新中…',
      'updated': '更新于 {time}',
      'state.loading': '正在统计用量…',
      'state.loading.hint': '首次统计需要读取历史会话日志，请稍候',
      'error.load': '费用数据暂时无法读取',
      'error.hint': '请检查 DSH 会话数据后重试',
      'error.retry': '重试',
      'error.stale': '刷新失败，显示的是上次数据',
      'balance.unavailable': '余额暂不可用',
      'balance.signedOut': '余额暂不可用：未配置 DeepSeek API Key 且未登录 DeepSeek 账号',
      'balance.failed': '余额读取失败，稍后会自动重试',
      'balance.loading': '正在读取账号余额…',
      'balance.stale': '余额接口暂不可用，当前显示上次记录的余额',
      'balance.staleAt': '显示 {time} 记录的上次余额',
      'balance.ariaStale': '，余额为上次记录',
      'balance.ariaUnavailable': '，余额暂不可用',
      'balance.label': '账号余额',
      'rail.balance': '余',
      'rail.today': '今',
      'rail.unit.10k': '万',
      'state.retrying': '重试中…',
      'note': '按模型用量与官方价格估算，仅供参考',
      'note.unpriced': '{count} 次未定价调用按 0 计',
      'row.aria': '{day} {date}，使用 {amount}',
      'row.ariaModels': '{day} {date}，使用 {amount}，其中 {models}',
      'loading.value': '--',
    };

    const en = {
      'trigger.balance': 'Balance',
      'trigger.today': 'Today',
      'trigger.aria': 'View model costs: account balance {balance}, today {today}',
      'trigger.loading': 'Estimating costs…',
      'trigger.open': 'View total spend, model breakdown and daily usage for the last 7 days',
      'trigger.icon': 'View model costs',
      'panel.title': 'Spending overview',
      'panel.subtitle': 'Usage & cost by model',
      'panel.close': 'Close cost panel',
      'total.label': 'Total spent',
      'today.label': 'Today',
      'weekTotal.label': 'Last 7 days',
      'week.title': 'Daily usage · last 7 days',
      'week.caption': 'Beijing calendar days',
      'week.empty': 'No model usage in the last 7 days',
      'day.today': 'Today',
      'day.noModelDetail': 'Historical record, no model breakdown',
      'weekday.0': 'Sun',
      'weekday.1': 'Mon',
      'weekday.2': 'Tue',
      'weekday.3': 'Wed',
      'weekday.4': 'Thu',
      'weekday.5': 'Fri',
      'weekday.6': 'Sat',
      'model.title': 'Model breakdown',
      'model.empty': 'No model details yet',
      'model.historical': 'Historical ledger',
      'model.noBreakdown': 'No model breakdown',
      'model.unknown': 'Unknown model',
      'model.unpriced': 'Unpriced',
      'model.callsUnit': 'calls',
      'model.row.aria': '{name}, amount {amount}, share {share}',
      'model.barAria': '{scope} cost share by model',
      'scope.today': 'Today',
      'scope.week': '7 days',
      'scope.aria': 'Model breakdown period',
      'provider.deepseekOfficial': 'DeepSeek official',
      'provider.zhipu': 'Zhipu',
      'provider.shanmou': 'Shanmou',
      'list.sep': ', ',
      'refresh.label': 'Refresh',
      'refresh.aria': 'Refresh balance and cost data',
      'refresh.busy': 'Refreshing…',
      'updated': 'Updated {time}',
      'state.loading': 'Calculating usage…',
      'state.loading.hint': 'The first pass reads historical session logs and may take a moment',
      'error.load': 'Cost data is temporarily unavailable',
      'error.hint': 'Check the DSH session data and try again',
      'error.retry': 'Retry',
      'error.stale': 'Refresh failed — showing the previous data',
      'balance.unavailable': 'Balance unavailable',
      'balance.signedOut': 'Balance unavailable: no DeepSeek API key is configured and no account is signed in',
      'balance.failed': 'Could not read the balance; it will retry automatically',
      'balance.loading': 'Reading account balance…',
      'balance.stale': 'Balance API unavailable — showing the last recorded balance',
      'balance.staleAt': 'Showing the last recorded balance from {time}',
      'balance.ariaStale': ', balance is the last recorded value',
      'balance.ariaUnavailable': ', balance unavailable',
      'balance.label': 'Balance',
      'rail.balance': 'B',
      'rail.today': 'T',
      'rail.unit.10k': 'k',
      'state.retrying': 'Retrying…',
      'note': 'Estimated from token usage and published model pricing',
      'note.unpriced': '{count} unpriced calls counted as 0',
      'row.aria': '{day} {date}, spent {amount}',
      'row.ariaModels': '{day} {date}, spent {amount}, including {models}',
      'loading.value': '--',
    };

    const dictionaries = { zh, en, ja: en, es: en, fr: en, de: en, ru: en, pt: en };

    const CSS = `
.cw-trigger{box-sizing:border-box;display:flex;align-items:center;justify-content:space-between;gap:6px;flex:1 1 100%;width:100%;min-width:0;height:36px;padding:0 7px 0 10px;overflow:hidden;border:.5px solid color-mix(in srgb,var(--dsw-alias-brand-primary) 16%,var(--dsw-alias-border-l1));border-radius:11px;background:linear-gradient(135deg,color-mix(in srgb,var(--dsw-alias-brand-primary) 9%,transparent),color-mix(in srgb,var(--dsw-alias-label-primary) 3%,transparent));color:var(--dsw-alias-label-primary);font-family:inherit;cursor:pointer;box-shadow:0 1px 2px color-mix(in srgb,var(--dsw-alias-label-primary) 5%,transparent);transition:background .18s ease,border-color .18s ease,box-shadow .18s ease}
.cw-trigger[data-wide="false"]{flex:0 1 100%;padding:2px 3px;justify-content:center}
@media (hover:hover){.cw-trigger:hover,.cw-trigger[aria-expanded="true"]{background:linear-gradient(135deg,color-mix(in srgb,var(--dsw-alias-brand-primary) 14%,transparent),color-mix(in srgb,var(--dsw-alias-label-primary) 4%,transparent));border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 38%,var(--dsw-alias-border-l1));box-shadow:0 3px 10px color-mix(in srgb,var(--dsw-alias-brand-primary) 14%,transparent)}}
.cw-trigger:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.cw-inline{display:flex;align-items:baseline;justify-content:space-between;gap:8px;flex:1 1 auto;min-width:0;line-height:1.15;white-space:nowrap}
.cw-inline-metric{display:inline-flex;align-items:baseline;gap:4px;min-width:0}
.cw-inline-label{flex:none;font-size:10px;font-weight:500;color:var(--dsw-alias-label-secondary);letter-spacing:.01em}
.cw-inline-balance[data-warn="true"] .cw-inline-label::after{content:"";display:inline-block;width:4px;height:4px;margin-left:3px;border-radius:50%;vertical-align:1px;background:var(--dsw-alias-state-warn-primary)}
.cw-inline-value{display:block;min-width:0;overflow:hidden;text-overflow:ellipsis;font-size:11.5px;font-weight:650;font-variant-numeric:tabular-nums;letter-spacing:-.01em;color:var(--dsw-alias-label-primary)}
.cw-inline-today .cw-inline-value{color:var(--dsw-alias-brand-primary)}
.cw-inline-balance[data-muted="true"] .cw-inline-value{color:var(--dsw-alias-label-secondary);font-weight:550}
.cw-inline-balance[data-stale="true"] .cw-inline-value{color:var(--dsw-alias-state-warn-primary)}
.cw-chevron{flex:none;color:var(--dsw-alias-label-secondary);transition:transform .18s ease}
.cw-trigger[aria-expanded="true"] .cw-chevron{transform:rotate(180deg)}
.cw-rail-values{display:flex;flex-direction:column;align-items:stretch;gap:1px;width:100%;min-width:0}
.cw-rail-row{display:flex;align-items:baseline;justify-content:space-between;gap:1px;min-width:0;font-size:9.5px;line-height:1.25;white-space:nowrap;overflow:hidden;font-variant-numeric:tabular-nums}
.cw-rail-label{flex:none;font-size:8.5px;font-weight:500;color:var(--dsw-alias-label-secondary)}
.cw-rail-amount{min-width:0;overflow:hidden;text-overflow:clip;font-weight:600;letter-spacing:-.02em;color:var(--dsw-alias-label-primary)}
.cw-rail-today .cw-rail-amount{color:var(--dsw-alias-brand-primary)}
.cw-rail-row[data-muted="true"] .cw-rail-amount{color:var(--dsw-alias-label-secondary);font-weight:500}
.cw-rail-row[data-stale="true"] .cw-rail-amount,.cw-rail-row[data-warn="true"] .cw-rail-label{color:var(--dsw-alias-state-warn-primary)}
.cw-panel{position:fixed;z-index:1100;box-sizing:border-box;display:flex;flex-direction:column;overflow:auto;overscroll-behavior:contain;padding:18px;border:.5px solid color-mix(in srgb,var(--dsw-alias-border-l1) 82%,var(--dsw-alias-brand-primary));border-radius:20px;background:var(--dsw-alias-bg-overlay);color:var(--dsw-alias-label-primary);box-shadow:0 22px 56px color-mix(in srgb,var(--dsw-alias-label-primary) 16%,transparent),0 3px 10px color-mix(in srgb,var(--dsw-alias-label-primary) 7%,transparent);font-family:inherit;font-size:13px;line-height:1.4;outline:none}
.cw-panel>*{flex-shrink:0}
.cw-head{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:16px}
.cw-title{display:flex;align-items:center;gap:10px;min-width:0}
.cw-title-icon{flex:none;display:grid;place-items:center;width:32px;height:32px;border-radius:11px;color:var(--dsw-alias-brand-primary);background:linear-gradient(135deg,color-mix(in srgb,var(--dsw-alias-brand-primary) 20%,transparent),color-mix(in srgb,var(--dsw-alias-brand-primary) 6%,transparent));box-shadow:inset 0 0 0 .5px color-mix(in srgb,var(--dsw-alias-brand-primary) 22%,transparent)}
.cw-title-text{display:flex;flex-direction:column;gap:2px;min-width:0}
.cw-title-main{font-size:15px;font-weight:650;line-height:1.25;letter-spacing:.005em}
.cw-title-sub{font-size:10.5px;line-height:1.3;color:var(--dsw-alias-label-secondary)}
.cw-icon-button{flex:none;display:inline-flex;align-items:center;justify-content:center;width:30px;height:30px;padding:0;border:0;border-radius:10px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;transition:background .16s ease,color .16s ease}
@media (hover:hover){.cw-icon-button:hover:not(:disabled){background:color-mix(in srgb,var(--dsw-alias-label-primary) 8%,transparent);color:var(--dsw-alias-label-primary)}}
.cw-icon-button:focus-visible,.cw-refresh:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.cw-total{position:relative;display:flex;flex-direction:column;gap:5px;margin-bottom:14px;padding:15px 15px 13px;border:.5px solid color-mix(in srgb,var(--dsw-alias-brand-primary) 22%,transparent);border-radius:17px;background:linear-gradient(140deg,color-mix(in srgb,var(--dsw-alias-brand-primary) 12%,transparent),color-mix(in srgb,var(--dsw-alias-brand-primary) 4%,transparent) 60%,color-mix(in srgb,var(--dsw-alias-label-primary) 2%,transparent));overflow:hidden}
.cw-total::before{content:"";position:absolute;right:-38px;top:-56px;width:150px;height:150px;border-radius:50%;background:radial-gradient(circle,color-mix(in srgb,var(--dsw-alias-brand-primary) 24%,transparent),transparent 70%);pointer-events:none}
.cw-total>*{position:relative;z-index:1}
.cw-total-head{display:flex;align-items:center;justify-content:space-between;gap:6px 8px;flex-wrap:wrap}
.cw-total-label{font-size:11px;font-weight:550;color:var(--dsw-alias-label-secondary);letter-spacing:.02em}
.cw-balance-pill{display:inline-flex;align-items:center;gap:4px;max-width:100%;padding:2px 8px;border-radius:999px;border:.5px solid color-mix(in srgb,var(--dsw-alias-brand-primary) 16%,transparent);background:color-mix(in srgb,var(--dsw-alias-bg-overlay) 55%,transparent);color:var(--dsw-alias-label-secondary);font-size:10px;line-height:1.5;white-space:nowrap;font-variant-numeric:tabular-nums}
.cw-balance-pill strong{font-weight:650;color:var(--dsw-alias-label-primary)}
.cw-balance-pill[data-stale="true"] strong{color:var(--dsw-alias-state-warn-primary)}
.cw-balance-pill[data-stale="true"]::before{content:"";flex:none;width:4px;height:4px;border-radius:50%;background:var(--dsw-alias-state-warn-primary)}
.cw-balance-pill[data-unavailable="true"]{color:var(--dsw-alias-state-warn-primary);border-color:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 28%,transparent)}
.cw-balance-pill[data-unavailable="true"] strong{color:var(--dsw-alias-state-warn-primary)}
.cw-total-value{font-size:31px;font-weight:700;line-height:1.16;letter-spacing:-.025em;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-primary);overflow-wrap:anywhere}
.cw-total-note{display:flex;align-items:flex-start;gap:5px;margin-top:1px;font-size:10px;line-height:1.45;color:var(--dsw-alias-state-warn-primary)}
.cw-total-note svg{flex:none;margin-top:1px}
.cw-total-meta{display:flex;align-items:center;justify-content:space-between;gap:8px 12px;flex-wrap:wrap;margin-top:6px;padding-top:9px;border-top:.5px solid color-mix(in srgb,var(--dsw-alias-brand-primary) 16%,transparent);font-size:11px;color:var(--dsw-alias-label-secondary)}
.cw-total-meta>span{display:inline-flex;align-items:baseline;gap:4px}
.cw-total-meta strong{font-weight:650;color:var(--dsw-alias-label-primary);font-variant-numeric:tabular-nums}
.cw-total-meta .cw-accent{color:var(--dsw-alias-brand-primary)}
.cw-section-head{display:flex;align-items:baseline;justify-content:space-between;gap:8px;margin-bottom:7px}
.cw-section-title{font-size:12px;font-weight:650;color:var(--dsw-alias-label-primary);letter-spacing:.005em}
.cw-section-sub{font-size:10px;color:var(--dsw-alias-label-secondary);white-space:nowrap}
.cw-model-card{margin-bottom:16px;padding:12px 12px 7px;border:.5px solid var(--dsw-alias-border-l1);border-radius:15px;background:color-mix(in srgb,var(--dsw-alias-label-primary) 3%,transparent)}
.cw-model-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px}
.cw-range{display:inline-flex;align-items:center;gap:2px;padding:2px;border-radius:9px;background:color-mix(in srgb,var(--dsw-alias-label-primary) 6%,transparent)}
.cw-range-button{appearance:none;border:0;border-radius:7px;padding:3px 8px;background:transparent;color:var(--dsw-alias-label-secondary);font-family:inherit;font-size:10px;font-weight:500;line-height:1.45;cursor:pointer;transition:background .16s ease,color .16s ease}
.cw-range-button[data-active="true"]{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 15%,var(--dsw-alias-bg-overlay));color:var(--dsw-alias-brand-primary);font-weight:650;box-shadow:inset 0 0 0 .5px color-mix(in srgb,var(--dsw-alias-brand-primary) 26%,transparent)}
@media (hover:hover){.cw-range-button[data-active="false"]:hover{color:var(--dsw-alias-label-primary)}}
.cw-range-button:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.cw-model-bar{display:flex;align-items:stretch;gap:2px;height:7px;margin:1px 0 9px;border-radius:999px;overflow:hidden;background:color-mix(in srgb,var(--dsw-alias-label-primary) 7%,transparent)}
.cw-model-seg{display:block;height:100%;min-width:2px;flex-basis:0;border-radius:999px;transition:flex-grow .35s ease}
.cw-tone-0{background:var(--dsw-alias-brand-primary)}
.cw-tone-1{background:var(--dsw-alias-state-success-primary)}
.cw-tone-2{background:var(--dsw-alias-state-warn-primary)}
.cw-tone-3{background:var(--dsw-alias-state-idle-primary)}
.cw-tone-4{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 55%,var(--dsw-alias-state-success-primary))}
.cw-tone-5{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 45%,var(--dsw-alias-state-idle-primary))}
.cw-model-list{display:flex;flex-direction:column}
.cw-model-row{display:flex;align-items:center;gap:8px;min-width:0;padding:5px 0}
.cw-model-row+.cw-model-row{border-top:.5px solid color-mix(in srgb,var(--dsw-alias-label-primary) 6%,transparent)}
.cw-model-dot{flex:none;width:7px;height:7px;border-radius:50%}
.cw-model-info{display:flex;flex-direction:column;gap:1px;min-width:0;flex:1 1 auto}
.cw-model-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;font-weight:600;line-height:1.35;color:var(--dsw-alias-label-primary)}
.cw-model-provider{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:9.5px;line-height:1.35;color:var(--dsw-alias-label-secondary)}
.cw-model-figures{flex:none;display:flex;align-items:baseline;gap:6px;white-space:nowrap;font-variant-numeric:tabular-nums}
.cw-model-money{font-size:12px;font-weight:650;color:var(--dsw-alias-label-primary)}
.cw-model-share{min-width:30px;text-align:right;font-size:10px;font-weight:500;color:var(--dsw-alias-label-secondary)}
.cw-model-empty{padding:12px 0 8px;text-align:center;font-size:11px;color:var(--dsw-alias-label-secondary)}
.cw-days{display:flex;flex-direction:column;gap:2px}
.cw-day{padding:6px 6px 5px;border-radius:10px;transition:background .16s ease}
.cw-day[data-today="true"]{background:linear-gradient(90deg,color-mix(in srgb,var(--dsw-alias-brand-primary) 10%,transparent),color-mix(in srgb,var(--dsw-alias-brand-primary) 4%,transparent))}
.cw-day-main{display:grid;grid-template-columns:62px minmax(32px,1fr) 80px;align-items:center;gap:10px}
.cw-day-label{display:flex;align-items:baseline;gap:5px;min-width:0;white-space:nowrap}
.cw-weekday{font-size:12px;font-weight:550;color:var(--dsw-alias-label-primary)}
.cw-day[data-today="true"] .cw-weekday{font-weight:650;color:var(--dsw-alias-brand-primary)}
.cw-date{font-size:9.5px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums}
.cw-track{height:6px;border-radius:999px;background:color-mix(in srgb,var(--dsw-alias-label-primary) 7%,transparent);overflow:hidden}
.cw-stack{display:flex;height:100%;min-width:3px;border-radius:999px;overflow:hidden;transition:width .35s ease}
.cw-stack-seg{display:block;height:100%;min-width:1px}
.cw-cost{text-align:right;font-size:12px;font-weight:550;line-height:1.4;font-variant-numeric:tabular-nums;white-space:nowrap;color:var(--dsw-alias-label-primary)}
.cw-day[data-today="true"] .cw-cost{font-weight:700}
.cw-day[data-zero="true"] .cw-cost{color:var(--dsw-alias-label-secondary);font-weight:400}
.cw-day-models{display:flex;flex-wrap:wrap;gap:4px 5px;padding:4px 0 0 72px}
.cw-model-chip{display:inline-flex;align-items:center;gap:4px;max-width:100%;min-width:0;padding:1px 6px 1px 5px;border-radius:999px;background:color-mix(in srgb,var(--dsw-alias-label-primary) 4%,transparent);font-size:9.5px;line-height:1.55;color:var(--dsw-alias-label-secondary);white-space:nowrap}
.cw-model-chip .cw-model-dot{width:5px;height:5px}
.cw-chip-name{overflow:hidden;text-overflow:ellipsis;max-width:92px;font-weight:500}
.cw-chip-cost{font-weight:650;color:var(--dsw-alias-label-primary);font-variant-numeric:tabular-nums}
.cw-model-chip[data-unpriced="true"] .cw-chip-cost{color:var(--dsw-alias-state-warn-primary)}
.cw-day-note{padding:1px 0;font-size:9.5px;color:var(--dsw-alias-label-secondary)}
.cw-foot{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:12px;padding-top:10px;border-top:.5px solid var(--dsw-alias-border-l1)}
.cw-foot-text{display:flex;flex-direction:column;gap:2px;min-width:0;font-size:10px;line-height:1.45;color:var(--dsw-alias-label-secondary)}
.cw-stale{font-size:10px;line-height:1.4;color:var(--dsw-alias-state-warn-primary)}
.cw-refresh{flex:none;display:inline-flex;align-items:center;gap:4px;padding:5px 9px;border:0;border-radius:8px;background:transparent;color:var(--dsw-alias-brand-primary);font-family:inherit;font-size:11px;font-weight:550;cursor:pointer;transition:background .16s ease}
@media (hover:hover){.cw-refresh:hover:not(:disabled){background:color-mix(in srgb,var(--dsw-alias-brand-primary) 10%,transparent)}}
.cw-refresh:disabled{opacity:.6;cursor:default}
.cw-spin{animation:cw-spin .9s linear infinite}
@keyframes cw-spin{to{transform:rotate(360deg)}}
.cw-state{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;min-height:208px;padding:20px 16px;text-align:center}
.cw-state-icon{display:grid;place-items:center;width:42px;height:42px;border-radius:13px;background:linear-gradient(135deg,color-mix(in srgb,var(--dsw-alias-brand-primary) 16%,transparent),color-mix(in srgb,var(--dsw-alias-brand-primary) 6%,transparent));color:var(--dsw-alias-brand-primary)}
.cw-state[data-error="true"] .cw-state-icon{background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 12%,transparent);color:var(--dsw-alias-state-error-primary)}
.cw-state-title{font-size:13px;font-weight:600;color:var(--dsw-alias-label-primary)}
.cw-state-hint{max-width:250px;font-size:11px;line-height:1.55;color:var(--dsw-alias-label-secondary)}
.cw-retry{display:inline-flex;align-items:center;gap:5px;margin-top:4px;padding:6px 14px;border:.5px solid color-mix(in srgb,var(--dsw-alias-brand-primary) 28%,transparent);border-radius:9px;background:color-mix(in srgb,var(--dsw-alias-brand-primary) 10%,transparent);color:var(--dsw-alias-brand-primary);font-family:inherit;font-size:12px;font-weight:550;cursor:pointer}
.cw-retry:disabled{opacity:.65;cursor:default}
.cw-retry:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.cw-visually-hidden{position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
@media (prefers-reduced-motion:reduce){.cw-trigger,.cw-chevron,.cw-model-seg,.cw-stack,.cw-range-button,.cw-icon-button,.cw-refresh,.cw-day{transition:none}.cw-spin{animation:none}}
`;

    function svgIcon(size, children, extraProps) {
      return h('svg', {
        xmlns: 'http://www.w3.org/2000/svg',
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': 'true', focusable: 'false',
        ...extraProps,
      }, ...children);
    }

    function WalletIcon({ size = 16 }) {
      return svgIcon(size, [
        h('path', { key: 'body', d: 'M3.5 8.5A2.5 2.5 0 0 1 6 6h10.5A2.5 2.5 0 0 1 19 8.5V10h.5a1.5 1.5 0 0 1 1.5 1.5v3a1.5 1.5 0 0 1-1.5 1.5H19v.5a2.5 2.5 0 0 1-2.5 2.5H6A2.5 2.5 0 0 1 3.5 16.5v-8Z' }),
        h('path', { key: 'flap', d: 'M16 10h5v5h-5a2.5 2.5 0 0 1 0-5Z' }),
        h('circle', { key: 'dot', cx: 16.4, cy: '12.5', r: '.85', fill: 'currentColor', stroke: 'none' }),
      ]);
    }

    function ChevronIcon({ size = 14 }) {
      return svgIcon(size, [h('path', { key: 'p', d: 'm7 10 5 5 5-5' })], { className: 'cw-chevron' });
    }

    function CloseIcon({ size = 16 }) {
      return svgIcon(size, [
        h('path', { key: 'a', d: 'm7 7 10 10' }),
        h('path', { key: 'b', d: 'm17 7-10 10' }),
      ]);
    }

    function RefreshIcon({ size = 13, spinning = false }) {
      return svgIcon(size, [
        h('path', { key: 'arc', d: 'M20 11a8 8 0 0 0-14.3-4.9L4 8' }),
        h('path', { key: 'arrow', d: 'M4 4v4h4' }),
        h('path', { key: 'arc2', d: 'M4 13a8 8 0 0 0 14.3 4.9L20 16' }),
        h('path', { key: 'arrow2', d: 'M20 20v-4h-4' }),
      ], spinning ? { className: 'cw-spin' } : undefined);
    }

    function ClockIcon({ size = 17 }) {
      return svgIcon(size, [
        h('circle', { key: 'c', cx: 12, cy: 12, r: 8.5 }),
        h('path', { key: 'h', d: 'M12 7.5V12l3 2' }),
      ]);
    }

    function AlertIcon({ size = 18 }) {
      return svgIcon(size, [
        h('circle', { key: 'c', cx: 12, cy: 12, r: 8.5 }),
        h('path', { key: 'l', d: 'M12 7.8v4.8' }),
        h('circle', { key: 'd', cx: 12, cy: '16.1', r: '.9', fill: 'currentColor', stroke: 'none' }),
      ]);
    }

    function formatMoney(value, currency) {
      const number = Number(value);
      if (!Number.isFinite(number)) return '--';
      const symbol = SYMBOLS[currency] || SYMBOLS.CNY;
      const sign = number < 0 ? '-' : '';
      const absolute = Math.abs(number);
      const formatted = absolute.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      return `${sign}${symbol}${formatted}`;
    }

    function formatClock(ms) {
      const value = Number(ms);
      if (!Number.isFinite(value)) return '';
      // Times are shown in the same Beijing calendar used for daily buckets.
      return new Date(value + 8 * 3600000).toISOString().slice(11, 19);
    }

    function formatAsOf(ms) {
      const value = Number(ms);
      if (!Number.isFinite(value) || value <= 0) return '';
      return new Date(value + 8 * 3600000).toISOString().slice(5, 16).replace('T', ' ');
    }

    function formatCount(value) {
      const number = Number(value);
      return Number.isFinite(number) ? number.toLocaleString('en-US') : '0';
    }

    /** Compact, label-free amount for the 56px rail (the panel shows exact values). */
    function formatRailAmount(value, t) {
      const number = Number(value);
      if (!Number.isFinite(number)) return '--';
      const sign = number < 0 ? '-' : '';
      const absolute = Math.abs(number);
      if (absolute >= 10000) {
        const scaled = absolute / 10000;
        return `${sign}${scaled >= 100 ? scaled.toFixed(0) : scaled.toFixed(1)}${t('rail.unit.10k')}`;
      }
      return `${sign}${absolute.toFixed(2)}`;
    }

    function weekdayOf(dayKey) {
      const parsed = Date.parse(`${dayKey}T00:00:00Z`);
      return Number.isFinite(parsed) ? new Date(parsed).getUTCDay() : 0;
    }

    function toneClass(index) {
      const safe = Number.isFinite(index) ? Math.abs(Math.trunc(index)) : 0;
      return `cw-tone-${safe % TONE_COUNT}`;
    }

    function prettyModelName(model, t) {
      const raw = String(model ?? '').trim();
      if (raw === '') return t('model.unknown');
      const key = raw.toLowerCase();
      const aliases = {
        'deepseek-v4-flash': 'DeepSeek V4 Flash',
        'deepseek-flash': 'DeepSeek Flash',
        'deepseek-v4-pro': 'DeepSeek V4 Pro',
        'deepseek-reasoner': 'DeepSeek Reasoner',
        'deepseek-chat': 'DeepSeek Chat',
        'deepseek-coder': 'DeepSeek Coder',
        'glm-5.3': 'GLM-5.3',
        'glm-5.3-flash': 'GLM-5.3 Flash',
        'glm-5.3-flashx': 'GLM-5.3 FlashX',
      };
      if (aliases[key]) return aliases[key];
      if (key.startsWith('deepseek-')) {
        return `DeepSeek ${raw.slice(9).split(/[-_]/).filter(Boolean).map((part) => part[0].toUpperCase() + part.slice(1)).join(' ')}`;
      }
      if (key.startsWith('glm-')) return `GLM-${raw.slice(4)}`;
      return raw;
    }

    function shortModelName(name) {
      return name.startsWith('DeepSeek ') ? name.slice(9) : name;
    }

    function providerLabel(provider, t) {
      const p = String(provider ?? '').toLowerCase();
      if (p === 'deepseek-official' || p === 'deepseek') return t('provider.deepseekOfficial');
      if (p === 'zhipu' || p === 'z-ai') return t('provider.zhipu');
      if (p === 'shanmou') return t('provider.shanmou');
      return String(provider ?? '').trim() || t('model.unknown');
    }

    function shareText(cost, total) {
      if (!(Number(total) > 0)) return '0%';
      const percent = (Number(cost) / Number(total)) * 100;
      if (percent > 0 && percent < 1) return '<1%';
      return `${Math.round(percent)}%`;
    }

    /**
     * Largest-remainder allocation to displayed cents. Model chips and rows
     * therefore add up exactly to the displayed daily / range total instead of
     * differing by one cent from independent rounding.
     */
    function allocateDisplayAmounts(values, totalValue) {
      const raws = values.map((value) => Math.max(0, Number(value) || 0));
      if (raws.length === 0) return [];
      const targetCents = Math.round((Number(totalValue) || 0) * 100);
      const exact = raws.map((value) => value * 100);
      const cents = exact.map((value) => Math.floor(value + 1e-9));
      const order = exact.map((value, index) => ({ index, fraction: value - Math.floor(value + 1e-9) }));
      let diff = targetCents - cents.reduce((sum, value) => sum + value, 0);
      if (diff > 0) {
        order.sort((left, right) => right.fraction - left.fraction || left.index - right.index);
        for (let step = 0; step < diff; step += 1) cents[order[step % order.length].index] += 1;
      } else if (diff < 0) {
        order.sort((left, right) => left.fraction - right.fraction || left.index - right.index);
        let guard = 0;
        while (diff < 0 && guard < order.length * 1000) {
          const index = order[guard % order.length].index;
          if (cents[index] > 0) {
            cents[index] -= 1;
            diff += 1;
          }
          guard += 1;
        }
      }
      return cents.map((value) => value / 100);
    }

    function apply(ctx) {
      const boundT = ctx.locale.bind(NS);

      function CostWidget(props) {
        const t = props.t || boundT;
        const wide = props.wide !== false;
        const panelId = `${useId().replace(/[^a-zA-Z0-9_-]/g, '')}-cost-panel`;

        const [snapshot, setSnapshot] = useState(null);
        const [status, setStatus] = useState('loading');
        const [refreshing, setRefreshing] = useState(false);
        const [open, setOpen] = useState(false);
        const [modelScope, setModelScope] = useState('week');
        const [position, setPosition] = useState(null);

        const triggerRef = useRef(null);
        const panelRef = useRef(null);
        const controllerRef = useRef(null);
        const requestSeq = useRef(0);

        const load = useCallback(async (force = false) => {
          const previous = controllerRef.current;
          // Background polling never stacks requests; a manual refresh or retry
          // supersedes any in-flight background request instead of being dropped.
          if (previous !== null && !force) return;
          if (force) {
            setRefreshing(true);
            if (previous !== null) {
              try { previous.abort(); } catch { /* already settled */ }
            }
          }
          const seq = requestSeq.current + 1;
          requestSeq.current = seq;
          const controller = new AbortController();
          controllerRef.current = controller;
          const timeout = window.setTimeout(() => {
            try { controller.abort(); } catch { /* already settled */ }
          }, FETCH_TIMEOUT_MS);
          try {
            const query = force ? '?force=1' : '';
            const response = await fetch(`${SNAPSHOT_PATH}${query}`, {
              method: 'GET',
              headers: { accept: 'application/json' },
              cache: 'no-store',
              credentials: 'same-origin',
              signal: controller.signal,
            });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const data = await response.json();
            if (!data || data.ok !== true || !Array.isArray(data.days)) throw new Error('invalid snapshot');
            if (seq !== requestSeq.current) return;
            setSnapshot(data);
            setStatus('ready');
          } catch {
            if (seq !== requestSeq.current) return;
            setStatus((previousStatus) => (previousStatus === 'ready' || previousStatus === 'stale' ? 'stale' : 'error'));
          } finally {
            window.clearTimeout(timeout);
            if (seq === requestSeq.current) {
              controllerRef.current = null;
              setRefreshing(false);
            }
          }
        }, []);

        useEffect(() => {
          load(false);
          const timer = window.setInterval(() => {
            if (document.visibilityState === 'visible') load(false);
          }, POLL_MS);
          const onVisible = () => { if (document.visibilityState === 'visible') load(false); };
          const onFocus = () => { load(false); };
          document.addEventListener('visibilitychange', onVisible);
          window.addEventListener('focus', onFocus);
          return () => {
            window.clearInterval(timer);
            document.removeEventListener('visibilitychange', onVisible);
            window.removeEventListener('focus', onFocus);
            requestSeq.current += 1;
            const active = controllerRef.current;
            controllerRef.current = null;
            if (active !== null) {
              try { active.abort(); } catch { /* already settled */ }
            }
          };
        }, [load]);

        const updatePosition = useCallback(() => {
          const trigger = triggerRef.current;
          if (!trigger) return;
          const rect = trigger.getBoundingClientRect();
          const viewportWidth = window.innerWidth || document.documentElement?.clientWidth || 1024;
          const viewportHeight = window.innerHeight || document.documentElement?.clientHeight || 768;
          const margin = 8;
          const gap = 8;
          const width = Math.max(1, Math.min(PANEL_WIDTH, viewportWidth - margin * 2));
          const left = Math.max(margin, Math.min(rect.left, viewportWidth - width - margin));
          const maxHeight = Math.max(1, viewportHeight - margin * 2);
          const panel = panelRef.current;
          const measured = panel ? panel.offsetHeight : 0;
          const height = Math.min(measured > 0 ? measured : 560, maxHeight);
          let top = rect.top - gap - height;
          if (top < margin) {
            top = rect.bottom + gap;
            if (top + height > viewportHeight - margin) top = Math.max(margin, viewportHeight - margin - height);
          }
          setPosition((previous) => {
            if (previous && previous.left === left && previous.top === top && previous.width === width && previous.maxHeight === maxHeight) return previous;
            return { left, top, width, maxHeight };
          });
        }, []);

        useLayoutEffect(() => {
          if (!open) {
            setPosition(null);
            return undefined;
          }
          updatePosition();
          const trigger = triggerRef.current;
          const panel = panelRef.current;
          const frame = requestAnimationFrame(() => {
            updatePosition();
            if (panel && typeof panel.focus === 'function') panel.focus({ preventScroll: true });
          });
          const onResize = () => updatePosition();
          window.addEventListener('resize', onResize);
          window.addEventListener('scroll', onResize, true);
          window.visualViewport?.addEventListener?.('resize', onResize);
          window.visualViewport?.addEventListener?.('scroll', onResize);
          let observer = null;
          if (typeof ResizeObserver === 'function' && panel) {
            observer = new ResizeObserver(() => updatePosition());
            observer.observe(panel);
            if (trigger) observer.observe(trigger);
          }
          return () => {
            cancelAnimationFrame(frame);
            window.removeEventListener('resize', onResize);
            window.removeEventListener('scroll', onResize, true);
            window.visualViewport?.removeEventListener?.('resize', onResize);
            window.visualViewport?.removeEventListener?.('scroll', onResize);
            observer?.disconnect();
          };
        }, [open, updatePosition]);

        useEffect(() => {
          if (!open) return undefined;
          const onPointerDown = (event) => {
            const target = event.target;
            if (panelRef.current?.contains(target)) return;
            if (triggerRef.current?.contains(target)) return;
            setOpen(false);
          };
          const onKeyDown = (event) => {
            if (event.key !== 'Escape') return;
            event.preventDefault();
            event.stopPropagation();
            setOpen(false);
            requestAnimationFrame(() => {
              if (triggerRef.current && typeof triggerRef.current.focus === 'function') {
                triggerRef.current.focus({ preventScroll: true });
              }
            });
          };
          document.addEventListener('pointerdown', onPointerDown, true);
          window.addEventListener('keydown', onKeyDown, true);
          return () => {
            document.removeEventListener('pointerdown', onPointerDown, true);
            window.removeEventListener('keydown', onKeyDown, true);
          };
        }, [open]);

        const hasSnapshot = snapshot !== null;
        const currency = snapshot?.currency || 'CNY';
        const balance = snapshot?.balance;
        const balanceOk = balance?.status === 'ok' && Number.isFinite(Number(balance.amount));
        const balanceStale = Boolean(balanceOk && balance.stale === true);
        const balanceWarn = balanceOk ? balanceStale : hasSnapshot;
        const balanceText = balanceOk ? formatMoney(balance.amount, balance.currency || currency) : '--';
        const balanceMuted = !balanceOk || balanceStale;
        const todayText = hasSnapshot ? formatMoney(snapshot.todayCost, currency) : '--';
        const balanceAsOfText = balanceStale ? formatAsOf(balance.asOf) : '';
        const balanceHint = balanceOk
          ? (balanceStale ? (balanceAsOfText !== '' ? t('balance.staleAt', { time: balanceAsOfText }) : t('balance.stale')) : '')
          : balance === undefined || balance === null ? t('balance.loading')
            : balance.reason === 'signed-out' ? t('balance.signedOut')
              : balance.reason === 'request-failed' || balance.reason === 'timeout' ? t('balance.failed')
                : t('balance.unavailable');

        let ariaLabel;
        let title;
        if (status === 'error' && !hasSnapshot) {
          ariaLabel = t('trigger.aria', { balance: '--', today: '--' });
          title = t('error.load');
        } else if (status === 'loading' && !hasSnapshot) {
          ariaLabel = t('trigger.loading');
          title = t('trigger.loading');
        } else {
          const baseAria = t('trigger.aria', { balance: balanceText, today: todayText });
          const balanceStatusNote = balanceOk ? (balanceStale ? t('balance.ariaStale') : '') : t('balance.ariaUnavailable');
          ariaLabel = `${baseAria}${balanceStatusNote}`;
          title = `${baseAria} · ${t('trigger.open')}${balanceHint ? ` · ${balanceHint}` : ''}`;
        }

        const railValues = h('span', { className: 'cw-rail-values', 'aria-hidden': 'true' },
          h('span', {
            className: 'cw-rail-row cw-rail-balance',
            'data-muted': balanceMuted ? 'true' : 'false',
            'data-stale': balanceStale ? 'true' : 'false',
            'data-warn': balanceWarn ? 'true' : 'false',
          },
          h('span', { className: 'cw-rail-label' }, t('rail.balance')),
          h('span', { className: 'cw-rail-amount' }, balanceOk ? formatRailAmount(balance.amount, t) : '--')),
          h('span', {
            className: 'cw-rail-row cw-rail-today',
            'data-muted': hasSnapshot ? 'false' : 'true',
          },
          h('span', { className: 'cw-rail-label' }, t('rail.today')),
          h('span', { className: 'cw-rail-amount' }, hasSnapshot ? formatRailAmount(snapshot.todayCost, t) : '--')));

        const inlineMetrics = h('span', { className: 'cw-inline' },
          h('span', {
            className: 'cw-inline-metric cw-inline-balance',
            'data-muted': balanceMuted ? 'true' : 'false',
            'data-stale': balanceStale ? 'true' : 'false',
            'data-warn': balanceWarn ? 'true' : 'false',
          },
          h('span', { className: 'cw-inline-label' }, t('trigger.balance')),
          h('span', { className: 'cw-inline-value' }, balanceText)),
          h('span', { className: 'cw-inline-metric cw-inline-today', 'data-muted': hasSnapshot ? 'false' : 'true' },
            h('span', { className: 'cw-inline-label' }, t('trigger.today')),
            h('span', { className: 'cw-inline-value' }, todayText)));

        const trigger = h('button', {
          ref: triggerRef,
          type: 'button',
          className: 'cw-trigger',
          'data-wide': String(wide),
          'data-state': status,
          title,
          'aria-label': ariaLabel,
          'aria-haspopup': 'dialog',
          'aria-expanded': open ? 'true' : 'false',
          'aria-controls': open ? panelId : undefined,
          'aria-busy': status === 'loading' && !hasSnapshot ? 'true' : undefined,
          onClick: () => {
            if (!open) load(false);
            setOpen(!open);
          },
        }, wide ? [inlineMetrics, h(ChevronIcon, { key: 'chevron', size: 13 })] : railValues);

        let panel = null;
        if (open && createPortal && typeof document !== 'undefined' && document.body) {
          let content;
          if (!hasSnapshot && status === 'error') {
            content = h('div', { className: 'cw-state', 'data-error': 'true', role: 'alert' },
              h('span', { className: 'cw-state-icon' }, h(AlertIcon, { size: 19 })),
              h('span', { className: 'cw-state-title' }, t('error.load')),
              h('span', { className: 'cw-state-hint' }, t('error.hint')),
              h('button', {
                type: 'button',
                className: 'cw-retry',
                disabled: refreshing,
                'aria-busy': refreshing ? 'true' : undefined,
                onClick: () => load(true),
              }, refreshing ? h(RefreshIcon, { size: 13, spinning: true }) : null, refreshing ? t('state.retrying') : t('error.retry')));
          } else if (!hasSnapshot) {
            content = h('div', { className: 'cw-state', role: 'status' },
              h('span', { className: 'cw-state-icon' }, h(ClockIcon, { size: 18 })),
              h('span', { className: 'cw-state-title' }, t('state.loading')),
              h('span', { className: 'cw-state-hint' }, t('state.loading.hint')));
          } else {
            const days = snapshot.days;
            const maxCost = Math.max(0, ...days.map((day) => Number(day.cost) || 0));
            const allZero = maxCost <= 0;

            // Aggregate per-model costs for a set of day buckets.
            const aggregateModels = (list) => {
              const merged = new Map();
              for (const day of list) {
                for (const model of Array.isArray(day.models) ? day.models : []) {
                  const key = typeof model.key === 'string' ? model.key : `${model.provider ?? ''}\u0000${model.model ?? ''}`;
                  const current = merged.get(key) ?? {
                    key, provider: model.provider ?? '', model: model.model ?? '',
                    cost: 0, calls: 0, tokens: 0, priced: model.priced !== false, historical: false,
                  };
                  current.cost += Number(model.cost) || 0;
                  current.calls += Number(model.calls) || 0;
                  current.tokens += Number(model.tokens) || 0;
                  if (model.priced === false) current.priced = false;
                  merged.set(key, current);
                }
              }
              return [...merged.values()].sort((left, right) => right.cost - left.cost || right.calls - left.calls || left.key.localeCompare(right.key));
            };

            const todayEntry = days.find((day) => day.date === snapshot.today) ?? days[days.length - 1];
            const weekModels = aggregateModels(days);
            const todayModels = aggregateModels(todayEntry ? [todayEntry] : []);
            // Palette ranks follow the trailing-week cost order, so a model keeps
            // the same color in the weekly distribution and in each daily row.
            const toneIndex = new Map();
            weekModels.forEach((model, index) => toneIndex.set(model.key, index));
            const toneFor = (key) => toneClass(toneIndex.has(key) ? toneIndex.get(key) : weekModels.length);

            const rows = days.map((day) => {
              const cost = Number(day.cost) || 0;
              const isToday = day.date === snapshot.today;
              const dayName = isToday ? t('day.today') : t(`weekday.${weekdayOf(day.date)}`);
              const shortDate = String(day.date).slice(5);
              const amount = formatMoney(cost, currency);
              const percent = maxCost > 0 && cost > 0 ? Math.max(3, Math.round((cost / maxCost) * 100)) : 0;
              const dayModels = (Array.isArray(day.models) ? day.models : []).filter((model) => (Number(model.calls) || 0) > 0 || (Number(model.tokens) || 0) > 0 || (Number(model.cost) || 0) > 0);
              const modelDisplayAmounts = allocateDisplayAmounts(dayModels.map((model) => model.cost), cost);
              const modelSummary = dayModels.map((model, index) => `${prettyModelName(model.model, t)} ${formatMoney(modelDisplayAmounts[index], currency)}`).join(t('list.sep'));
              const rowAria = dayModels.length > 0
                ? t('row.ariaModels', { day: dayName, date: shortDate, amount, models: modelSummary })
                : t('row.aria', { day: dayName, date: shortDate, amount });
              const segments = cost > 0
                ? dayModels.filter((model) => (Number(model.cost) || 0) > 0).map((model) => h('span', {
                  key: model.key,
                  className: `cw-stack-seg ${toneFor(model.key)}`,
                  style: { width: `${((Number(model.cost) || 0) / cost) * 100}%` },
                }))
                : [];
              const main = h('div', { className: 'cw-day-main' },
                h('span', { className: 'cw-day-label' },
                  h('span', { className: 'cw-weekday' }, dayName),
                  h('span', { className: 'cw-date' }, shortDate)),
                h('span', { className: 'cw-track', 'aria-hidden': 'true' },
                  cost > 0 && percent > 0
                    ? h('span', { className: 'cw-stack', style: { width: `${percent}%` } },
                      segments.length > 0 ? segments : h('span', { className: 'cw-stack-seg cw-tone-0', style: { width: '100%' } }))
                    : null),
                h('span', { className: 'cw-cost' }, amount));

              let modelRow = null;
              if (dayModels.length > 0) {
                modelRow = h('div', { className: 'cw-day-models' },
                  dayModels.map((model, index) => {
                    const fullName = prettyModelName(model.model, t);
                    const provider = providerLabel(model.provider, t);
                    const calls = formatCount(model.calls);
                    const tip = `${provider} · ${fullName} · ${calls} ${t('model.callsUnit')}${model.priced === false ? ` · ${t('model.unpriced')}` : ''}`;
                    return h('span', {
                      key: model.key,
                      className: 'cw-model-chip',
                      title: tip,
                      'data-unpriced': model.priced === false ? 'true' : 'false',
                    },
                    h('span', { className: `cw-model-dot ${toneFor(model.key)}`, 'aria-hidden': 'true' }),
                    h('span', { className: 'cw-chip-name' }, shortModelName(fullName)),
                    h('span', { className: 'cw-chip-cost' }, formatMoney(modelDisplayAmounts[index], currency)));
                  }));
              } else if (day.source === 'ledger' && cost > 0) {
                modelRow = h('div', { className: 'cw-day-models' },
                  h('span', { className: 'cw-day-note' }, t('day.noModelDetail')));
              }

              return h('div', {
                key: day.date,
                className: 'cw-day',
                'data-today': isToday ? 'true' : 'false',
                'data-zero': cost <= 0 ? 'true' : 'false',
                role: 'listitem',
                'aria-label': rowAria,
              }, main, modelRow);
            });

            const selectedModels = modelScope === 'today' ? todayModels : weekModels;
            const selectedTotal = modelScope === 'today' ? (Number(snapshot.todayCost) || 0) : (Number(snapshot.weekTotal) || 0);
            const knownSum = selectedModels.reduce((sum, model) => sum + model.cost, 0);
            const historicalResidual = Math.max(0, selectedTotal - knownSum);
            const breakdown = selectedModels.map((model) => ({ ...model, share: selectedTotal > 0 ? model.cost / selectedTotal : 0 }));
            if (historicalResidual > 0.005) {
              breakdown.push({
                key: '__historical__', provider: '', model: '', cost: historicalResidual, calls: null, tokens: 0,
                priced: true, historical: true, share: selectedTotal > 0 ? historicalResidual / selectedTotal : 0,
              });
            }
            const scopeLabel = t(modelScope === 'today' ? 'scope.today' : 'scope.week');
            const breakdownAmounts = allocateDisplayAmounts(breakdown.map((model) => model.cost), selectedTotal);
            const displayBreakdown = breakdown.map((model, index) => ({ ...model, displayCost: breakdownAmounts[index] }));
            const modelSection = h('div', { className: 'cw-model-card' },
              h('div', { className: 'cw-model-head' },
                h('span', { className: 'cw-section-title' }, t('model.title')),
                h('div', { className: 'cw-range', role: 'group', 'aria-label': t('scope.aria') },
                  ['today', 'week'].map((value) => h('button', {
                    key: value,
                    type: 'button',
                    className: 'cw-range-button',
                    'data-active': modelScope === value ? 'true' : 'false',
                    'aria-pressed': modelScope === value ? 'true' : 'false',
                    onClick: () => setModelScope(value),
                  }, t(value === 'today' ? 'scope.today' : 'scope.week'))))),
              displayBreakdown.length > 0 ? h(React.Fragment, null,
                h('div', {
                  className: 'cw-model-bar',
                  role: 'img',
                  'aria-label': t('model.barAria', { scope: scopeLabel }),
                }, displayBreakdown.filter((model) => model.share > 0).map((model) => {
                  const name = model.historical ? t('model.historical') : prettyModelName(model.model, t);
                  return h('span', {
                    key: model.key,
                    className: `cw-model-seg ${toneFor(model.key)}`,
                    style: { flexGrow: Math.max(model.share, 0.0001) },
                    title: `${name} ${formatMoney(model.displayCost, currency)} (${shareText(model.cost, selectedTotal)})`,
                  });
                })),
                h('div', { className: 'cw-model-list', role: 'list' }, displayBreakdown.map((model) => {
                  const name = model.historical ? t('model.historical') : prettyModelName(model.model, t);
                  const provider = model.historical ? t('model.noBreakdown') : providerLabel(model.provider, t);
                  const amount = formatMoney(model.displayCost, currency);
                  const share = shareText(model.cost, selectedTotal);
                  const metaParts = [provider];
                  if (model.calls !== null) metaParts.push(`${formatCount(model.calls)} ${t('model.callsUnit')}`);
                  if (model.priced === false) metaParts.push(t('model.unpriced'));
                  return h('div', {
                    key: model.key,
                    className: 'cw-model-row',
                    role: 'listitem',
                    'aria-label': t('model.row.aria', { name, amount, share }),
                  },
                  h('span', { className: `cw-model-dot ${toneFor(model.key)}`, 'aria-hidden': 'true' }),
                  h('span', { className: 'cw-model-info' },
                    h('span', { className: 'cw-model-name', title: `${model.provider ? `${model.provider} / ` : ''}${model.model || name}` }, name),
                    h('span', { className: 'cw-model-provider' }, metaParts.join(' · '))),
                  h('span', { className: 'cw-model-figures' },
                    h('span', { className: 'cw-model-money' }, amount),
                    h('span', { className: 'cw-model-share' }, share)));
                })))
                : h('div', { className: 'cw-model-empty', role: 'status' }, t('model.empty')));

            const unpricedCalls = Number(snapshot.coverage?.unpricedCalls) || 0;
            const balanceNote = balanceOk
              ? (balanceStale ? (balanceAsOfText !== '' ? t('balance.staleAt', { time: balanceAsOfText }) : t('balance.stale')) : '')
              : balanceHint;
            content = h(React.Fragment, null,
              h('div', { className: 'cw-total' },
                h('div', { className: 'cw-total-head' },
                  h('span', { className: 'cw-total-label' }, t('total.label')),
                  h('span', {
                    className: 'cw-balance-pill',
                    title: balanceHint || t('balance.label'),
                    'data-stale': balanceStale ? 'true' : 'false',
                    'data-unavailable': balanceOk ? 'false' : 'true',
                  },
                  h('span', null, t('balance.label')),
                  h('strong', null, balanceText))),
                h('span', { className: 'cw-total-value', title: formatMoney(snapshot.totalCost, currency) }, formatMoney(snapshot.totalCost, currency)),
                h('div', { className: 'cw-total-meta' },
                  h('span', null, t('today.label'), h('strong', { className: 'cw-accent' }, formatMoney(snapshot.todayCost, currency))),
                  h('span', null, t('weekTotal.label'), h('strong', null, formatMoney(snapshot.weekTotal, currency)))),
                balanceNote !== ''
                  ? h('span', { className: 'cw-total-note', role: 'status' }, h(AlertIcon, { size: 11 }), balanceNote)
                  : null),
              modelSection,
              h('div', { className: 'cw-section-head' },
                h('span', { className: 'cw-section-title' }, t('week.title')),
                h('span', { className: 'cw-section-sub' }, t('week.caption'))),
              allZero
                ? h('div', { className: 'cw-state', role: 'status', style: { minHeight: '120px' } },
                  h('span', { className: 'cw-state-hint' }, t('week.empty')))
                : h('div', { className: 'cw-days', role: 'list' }, rows),
              h('div', { className: 'cw-foot' },
                h('div', { className: 'cw-foot-text' },
                  h('span', null, `${t('note')}${unpricedCalls > 0 ? ` · ${t('note.unpriced', { count: unpricedCalls.toLocaleString('en-US') })}` : ''}`),
                  status === 'stale'
                    ? h('span', { className: 'cw-stale', role: 'status' }, t('error.stale'))
                    : h('span', null, t('updated', { time: formatClock(snapshot.generatedAt) }))),
                h('button', {
                  type: 'button',
                  className: 'cw-refresh',
                  disabled: refreshing,
                  'aria-label': t('refresh.aria'),
                  'aria-busy': refreshing ? 'true' : undefined,
                  onClick: () => load(true),
                }, h(RefreshIcon, { size: 13, spinning: refreshing }), refreshing ? t('refresh.busy') : t('refresh.label'))));
          }

          panel = createPortal(h('div', {
            ref: panelRef,
            id: panelId,
            role: 'dialog',
            'aria-label': t('panel.title'),
            tabIndex: -1,
            className: 'cw-panel',
            style: position
              ? { left: `${position.left}px`, top: `${position.top}px`, width: `${position.width}px`, maxHeight: `${position.maxHeight}px`, visibility: 'visible' }
              : { left: '8px', top: '8px', width: `${PANEL_WIDTH}px`, visibility: 'hidden' },
          },
          h('div', { className: 'cw-head' },
            h('div', { className: 'cw-title' },
              h('span', { className: 'cw-title-icon' }, h(WalletIcon, { size: 17 })),
              h('span', { className: 'cw-title-text' },
                h('span', { className: 'cw-title-main' }, t('panel.title')),
                h('span', { className: 'cw-title-sub' }, t('panel.subtitle')))),
            h('button', {
              type: 'button',
              className: 'cw-icon-button',
              'aria-label': t('panel.close'),
              title: t('panel.close'),
              onClick: () => {
                setOpen(false);
                requestAnimationFrame(() => {
                  if (triggerRef.current && typeof triggerRef.current.focus === 'function') {
                    triggerRef.current.focus({ preventScroll: true });
                  }
                });
              },
            }, h(CloseIcon, { size: 16 }))),
          content), document.body);
        }

        return h(React.Fragment, null, trigger, panel);
      }

      ctx.effect(() => ctx.locale.register(NS, dictionaries), 'cost-widget: copy');

      ctx.effect(() => {
        const style = document.createElement('style');
        style.setAttribute('data-dsh-cost-widget', '');
        style.textContent = CSS;
        document.head.appendChild(style);
        return () => { style.remove(); };
      }, 'cost-widget: styles');

      ctx.effect(
        () => ctx.slots.inject('sidebar.footer.action', () =>
          ctx.slots.register({
            name: 'sidebar.footer.action',
            id: 'cost-widget',
            order: 20,
            locale: NS,
          }, CostWidget)),
        'cost-widget: sidebar footer action',
      );
    }

    return {
      inject: ['slots', 'locale'],
      apply,
    };
  },
});

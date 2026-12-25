# DSH 费用插件 dsh-Cost：DeepSeek Harness 余额与模型费用小组件

**简体中文** | [English](README.en.md)

[ufodba/dsh-Cost](https://github.com/ufodba/dsh-Cost.git) · **v1.1.0** · **MIT License**

`dsh-Cost`（插件包名 `@local/dsh-cost-widget`）是一个运行在 **DSH（DeepSeek Harness）** 中的侧边栏费用小组件 / DSH 插件。它在侧边栏左下角用一行显示 **DeepSeek 账号余额**和**今日模型已用费用**；点击后可以查看累计总费用、今日与近 7 天的**模型费用分布**，以及近 7 天**每日使用情况与逐模型费用明细**。

如果你正在寻找：DSH 费用插件、DeepSeek Harness 余额显示、DeepSeek API 余额监控、DeepSeek token 用量与花费统计、多模型费用对比、大模型成本追踪（LLM cost tracker）或侧边栏用量仪表盘，这个项目就是为此而做的。

**English overview:** `dsh-Cost` is an open-source **DeepSeek Harness cost widget plugin** for the DSH sidebar — a local-first **LLM cost tracker and token usage monitor** that shows DeepSeek account balance, today's model spend, per-model cost breakdown, and a seven-day usage dashboard. [Read the English README →](README.en.md)

## 界面预览

![费用小组件界面预览：费用概览、账号余额、模型分布以及带模型费用标签的近 7 天每日使用情况](https://cdn.jsdelivr.net/gh/ufodba/dsh-Cost@main/docs/assets/cost-widget-preview.png)

<p align="center"><sub>费用概览面板与左下角单行费用卡片 · <a href="https://cdn.jsdelivr.net/gh/ufodba/dsh-Cost@main/docs/assets/cost-widget.png">查看原尺寸大图</a></sub></p>

## 功能亮点

- **账号余额常驻显示**：优先通过 DSH 凭据库中的 `DEEPSEEK_API_KEY` 查询 DeepSeek 官方余额接口；不可用时回退到 DSH 登录账号钱包或上次余额快照，并明确标注数据状态。
- **今日已用费用**：按北京时间自然日统计当天所有已完成模型调用的估算费用，打开 DSH 就能看到今日花了多少。
- **区分不同模型**：按 `provider + model` 路由分别统计费用、调用次数与 token。面板中的「模型分布」可在「今日 / 近 7 天」间切换，展示每个模型的费用、占比、调用次数和分色占比条；每日列表也带逐模型费用标签与堆叠条，例如 `DeepSeek V4 Flash`、`DeepSeek Flash`、`DeepSeek V4 Pro`、`GLM-5.3` 等。
- **近 7 天每日趋势**：每天一行费用、相对占比条与模型明细，今天高亮显示；可区分会话日志明细与历史账本记录。
- **单行满宽费用条**：默认展开侧边栏时，左下角卡片占满父区域宽度（实测 264 × 36px），一行显示「余额 … 今日 …」；手动收起为窄轨时保留紧凑两行金额。
- **现代主题化界面**：渐变总览卡片、余额胶囊、分段切换、模型色点与堆叠图；全部颜色使用 DSH 宿主主题变量，自动适配亮色 / 暗色主题，支持中英文界面。
- **增量读取与本地优先**：直接读取本机 DSH 会话日志，按文件大小与修改时间增量刷新并缓存；费用与用量不上传，唯一对外请求是查询 DeepSeek 官方余额。
- **开箱即用**：无需启用 `dsh-cost-meter`、`dsh-budget` 等其他计费插件，无第三方 UI 依赖。

## 适用场景

- 想在 **DSH 左下角直接看到 DeepSeek 余额和今日 API 花费**。
- 同时使用 `deepseek-flash`、`deepseek-v4-flash`、Pro/Reasoner 或第三方模型（如 GLM-5.3），需要知道钱主要花在哪个模型上。
- 想看 **近一周每日 token 成本趋势**，但不想手工翻会话日志或对账。
- 用 DSH 进行多会话、多子代理开发，希望有一个低干扰的本地费用仪表盘。
- 在国内网络环境下使用，需要中文界面与本地计算。

## 安装

要求：已安装 **DeepSeek Harness（DSH）Desktop**（已验证 `0.3.0-rc.5`）及 Node.js 22+。

```bash
git clone https://github.com/ufodba/dsh-Cost.git
```

将该目录作为本地 bundle 安装到当前 DSH profile：

1. 在 DSH 的 Plugin Manager 中点击 **Plugins → Add plugin**，选择克隆下来的目录；或调用 `plugin_manager` 的 `install_bundle`，目标为本地目录绝对路径。
2. 确认插件 `@local/dsh-cost-widget` 已启用。安装并激活后，侧边栏左下角会自动出现费用卡片，无需重启，也无需启用其他计费插件。
3. 更新时执行 `git pull`，随后在 Plugin Manager 中重新启用插件（或重启 DSH）即可加载新版本。

更多实现与计费口径见 [中文详情](docs/DETAIL.zh.md) 与 [English details](docs/DETAIL.md)。

## 常见问题 FAQ

### dsh-Cost 是什么？和 DSH 是什么关系？

dsh-Cost 是第三方开源的 **DeepSeek Harness（DSH）插件**，通过 DSH 的 `sidebar.footer.action` 插槽在左下角渲染费用卡片，通过 Host 路由读取本地汇总和 DeepSeek 官方余额，不修改 DSH 本体。

### 这里显示的余额是哪个账号的余额？

优先使用 DSH 凭据库中的 `DEEPSEEK_API_KEY`（或同名环境变量）查询 DeepSeek 开放平台 `/user/balance` 返回的钱包总额，也就是实际为模型调用付费的账号。若 Key 不可用，会回退到 DSH 当前登录账号的钱包或上次记录的快照，并在界面显示警示状态。

### 费用是官方账单吗？和 DeepSeek 平台账单一致吗？

不是官方账单。费用是本地估算：读取 DSH 会话日志中每条已完成 `assistant/message` 上报的输入、缓存读取、缓存写入、输出 token，再按事件发生时刻的模型价格（含 DeepSeek 峰谷时段）与汇率换算为人民币。实际扣费受套餐、折扣、价格调整等影响，请以 DeepSeek 平台账单为准。

### 能区分哪些模型？未定价模型怎么处理？

按 `provider + model` 路由区分，内置 DeepSeek Flash / V4 Flash / V4 Pro / Reasoner、智谱 GLM-5.3 / GLM-5.3 Flash 及 Shanmou 内部路由等价格口径，并会把模型 ID 美化为可读名称。其他未知模型仍统计调用次数和 token，但费用按 0 计并标注「未定价」；没有会话明细的历史账本金额单列为「历史账本记录」。

### 需要额外安装 dsh-cost-meter 或 dsh-budget 吗？

不需要。dsh-Cost 自带会话日志计费、余额查询与缓存。若本机恰好存在 `dsh-cost-meter` 的 `ledger.json`，只会用其中的汇率与历史缺失日期的账本数据做补充，不依赖插件运行，也不会重复计费。

### 首次点击为什么显示 `--` 或「正在统计用量」？

第一次需要解压并汇总历史 DSH 会话日志，通常需要数秒到十几秒；完成后自动显示，后续只增量读取当前活跃会话日志，并每 15 秒自动刷新。也可以在面板中点击「刷新」强制更新余额与费用。

### 会不会上传我的用量或 API Key？

不会上传用量。所有费用汇总都在本机完成，缓存只写入 `$DSH_HOME/storages/cost-widget/cache.v1.json`。唯一的对外网络请求是使用 API Key 访问 `https://api.deepseek.com/user/balance`；Key 只出现在请求头中，不写入日志、快照或缓存。

### 支持哪些平台和主题？

当前已在 **DSH Desktop 0.3.0-rc.5（Windows）** 实测验证，亮色 / 暗色主题由宿主主题变量驱动，界面支持中英文。macOS、Linux 未单独实测。

## 数据来源与计费口径

- **主数据源**：`$DSH_HOME/sessions` 下的 `session.v*.jsonl` / `.jsonl.zstd` 会话日志，涵盖所有子代理会话；每条完成的 `assistant/message` 按 provider/model、token 用量与事件时间计价，`reasoningTokens` 已包含在输出中，不重复计费。
- **历史补充**：可选读取 `$DSH_HOME/storages/cost-meter/ledger.json`，仅对会话日志没有用量的日期补充累计与每日视图，同一天不会双计。
- **余额**：官方余额接口优先，失败时回退 `deepseekAccount.getBalance` 与账本快照；结果缓存 45 秒，手动刷新可绕过。
- **时区**：日界、峰谷时段、每日明细与「更新于」时间固定为北京时间（Asia/Shanghai）。

更完整的单价表、峰谷时间、缓存格式与已知限制请阅读 [docs/DETAIL.zh.md](docs/DETAIL.zh.md)。

## 项目结构

| 文件 | 作用 |
| --- | --- |
| `index.js` | Host 入口：`/cost-widget/snapshot` 路由、余额查询与缓存 |
| `client.js` | 客户端：左下角单行卡片、费用面板、模型分布与每日明细、自动刷新、主题样式 |
| `host/cost.js` | 模型单价、峰谷时段、北京时间日界与费用计算 |
| `host/usage.js` | 会话日志增量聚合、按日按模型统计、可选账本补充、版本化缓存 |
| `cordis.patch.yml` | DSH 插件 bundle 配置 |
| `locale/*.json` | 插件管理器中的中英文标题、描述与详情入口 |
| `icon.svg` | 插件图标 |
| `test/cost.test.mjs` | 计价、日期边界、余额归一化、模型聚合、缓存恢复测试 |
| `docs/assets/cost-widget-preview.png` | README 界面预览截图（329 × 738，原图等比缩小一半） |
| `docs/assets/cost-widget.png` | 界面预览原尺寸大图（658 × 1477） |

## 开发与验证

```bash
node --check client.js
node --check index.js
node --test test/cost.test.mjs
```

当前 **10/10 测试通过**，覆盖峰谷计价、北京时间日界、余额归一化、会话解析、按模型聚合、未定价标记与缓存重建恢复。已在真实 DSH Desktop 运行环境验证：触发条与父容器同为 264 × 36px、单行无横向溢出，详情面板 372 × 797px 完整渲染模型分布与近 7 天每日模型标签。

## 文档与链接

- 仓库：[https://github.com/ufodba/dsh-Cost](https://github.com/ufodba/dsh-Cost)
- 中文功能与计费说明：[docs/DETAIL.zh.md](docs/DETAIL.zh.md)
- English details: [docs/DETAIL.md](docs/DETAIL.md)
- English README: [README.en.md](README.en.md)
- 问题反馈：[GitHub Issues](https://github.com/ufodba/dsh-Cost/issues)

## 许可

[MIT License](LICENSE) © 2026 ufodba

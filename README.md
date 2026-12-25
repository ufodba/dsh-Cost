# 费用小组件 / Cost widget

仓库：[ufodba/dsh-Cost](https://github.com/ufodba/dsh-Cost.git) · 版本 v1.1.0 · MIT License

DSH（deepseek harness） 侧边栏左下角的费用卡片：默认以一行占满父区域宽度，显示 DeepSeek 账号余额与今日模型已用费用。点击查看累计总费用、今日/近 7 天模型费用分布，以及近 7 天每日使用情况（每天带模型费用明细与分色占比条）。

## 界面预览

![费用小组件界面预览：费用概览、账号余额、模型分布以及带模型费用标签的近 7 天每日使用情况](https://cdn.jsdelivr.net/gh/ufodba/dsh-Cost@main/docs/assets/cost-widget-preview.png)

<p align="center"><sub>费用概览面板与左下角单行费用卡片 · <a href="https://cdn.jsdelivr.net/gh/ufodba/dsh-Cost@main/docs/assets/cost-widget.png">查看原尺寸大图</a></sub></p>

- 中文详情：[docs/DETAIL.zh.md](docs/DETAIL.zh.md)
- English details: [docs/DETAIL.md](docs/DETAIL.md)

## 安装

将本目录作为本地 bundle 安装到当前 profile（例如通过 Plugin Manager 的 **Plugins → Add plugin**，或 `plugin_manager` 的 `install_bundle`）。安装后左下角会自动出现卡片；无需重启，也无需启用 `dsh-cost-meter`。

## 结构

| 文件 | 作用 |
| --- | --- |
| `index.js` | Host 入口：快照路由、余额读取与缓存 |
| `host/cost.js` | 模型单价、峰谷时段与北京时间日界 |
| `host/usage.js` | 会话日志增量聚合、可选账本补充、持久缓存 |
| `client.js` | 左下角卡片、详情弹层、自动刷新与样式 |
| `locale/*.json` | 插件管理器的中英文标题、描述与详情入口 |
| `icon.svg` | 插件图标 |
| `docs/assets/cost-widget-preview.png` | README 界面预览截图（329 × 738，原图等比缩小一半） |
| `docs/assets/cost-widget.png` | 界面预览原尺寸大图（658 × 1477） |

费用与用量仅在本机读取和汇总；唯一的对外请求是向 DeepSeek 官方余额接口查询账号余额。费用为估算值，实际扣费以 DeepSeek 平台账单为准。

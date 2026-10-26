# AI榜单多来源与可视化 · 0.10.1

2026-10-22，Asia/Shanghai。用户要求在AI排名中增加多个数据来源，与原站同步，选择后统一可视化；延续原紫色视觉与现有业务。

## 本次交付

最多同时选4个来源；每源单独展开，使用相同的条形图、分项雷达图、性能—成本散点图和数据表。支持国模/全球、场景/维度、来源内评测项、原始性能/成本/同源性价比、关键词、前5/10/20/50、最多4模型能力对照和CSV导出。筛选可复制URL，自动刷新保留筛选、滚动与卡片折叠状态。

各来源不混算总分；ECI不是百分制，置信区间原样保留。分项不全时只比较共同存在的分项；无成本时不绘制成本图，不用目录价格替代不同推理配置的评测成本。CSV导出保留口径、来源、原始时间和同步时间。

## 数据来源

| 来源 | 接入与字段 | 原始范围与限制 |
|---|---|---|
| [Epoch AI ECI](https://epoch.ai/eci) | 官方 `/data/eci_scores.csv`；270记录；ECI/置信区间/机构/国家/模型发布日期 | CC BY署名。模型发布日期不当成榜单更新日期；HTTP未提供文件更新时间时明确未知。 |
| [LiveBench](https://livebench.ai/) | 当前网站公开JS版本配置发现最新批次，再取其公开 table/categories/cost；49记录，综合+7类分项 | 当前批次20261014；按原站计算各类别平均再等权平均。成本=sum任务总成本/sum题数，缺任何计价项则不补零。这里显示每评测任务成本，不混称每成功任务成本。 |
| [LiveCodeBench](https://livecodebench.github.io/) | 原站公开 performances_generation.json；28个覆盖同一完整题集的记录 | 当前公开文件原站更新时间2025-08-01；题目窗口另显示。仅显示公开全集均值，不冒充原站任意日期窗口的名次，也不把抓取时间写成新评测日期。 |
| Artificial Analysis | 保留用户先前批准的8条带日期公开快照 | 未配置API密钥，因此仍明确标人工快照，不进入自动同步任务。 |

三个自动来源首次实际接入成功；公开内容库共11个评测快照。来源能力元数据与目录同名型号不强行合并。StepFun国模归属已按原站公开机构元数据核对。

## 自动同步

用户本次明确要求持续同步，因此安装启用 `ai-broker-rankings.timer`：每5分钟一次，独立oneshot运行 `scripts/ingest-content.mjs --rankings --output <项目>/data/content-store.json`。原业务Web服务不执行远程采集，不暴露任意URL抓取接口。页面每60秒检查公开内容revision，有更新再重绘。用户正在输入或页面隐藏时不打断。

同步为定时检查，不保证与原站秒级同时更新；还受上游CDN、网络、源公开频率影响。每源显示最近检查、最近成功、原始批次/文件更新；失败保留数据并标过期。手动AA不会被刷新任务伪造新日期。

CSV/JSON支持ETag、Last-Modified和304；版本化normalizer升级时绕过旧validator重建一次。LiveBench每次从当前公开首页与脚本发现新批次，避免写死日期。常规响应5MB，公开LCB文件单独允许8MB、全局上限10MB；12秒超时，至多2次尝试，拒绝重定向，目标域名固定白名单。内容仍通过锁、revision校验和原子替换发布。

定时任务网络环境文件在私有 `.runtime` 中、权限600，不进入静态目录、不打印内容。当前机器验证人工运行Result=success/ExecMainStatus=0，并确认下次日历触发时间有效。

## 验证与审查

- 新来源/元数据、CSV解析、原始尺度、同口径成本、完整题集、304保留、国模机构、多来源筛选与评测项恢复均有测试。
- SVG条形/雷达/成本图、缺失数据提示、模型选择/XSS转义，以及API来源与revision检查均有测试。
- 独立只读审查：修复国模StepFun遗漏、O3机构识别、隐藏模型占用对比名额和失效批次链接问题；对应回归先失败后通过。
- 全部Node测试36项通过；原14项改版浏览器、8项旧UI回归通过；新增榜单浏览器验证另记录最终数量。
- 真实内容视口375/768/1024/1440验证图表在自身容器内滚动，不撑宽页面。

## 发布与回滚

本轮前完整应用/公开内容备份：`/home/maxon/workspace/.runtime/ai-broker-backups/20261022-rankings-before/application.tar.gz`。不迁移或重写业务库，不改账号/任务/消息/订单。静态候选dist-staging验证后切换，重启现有ai-broker.service。

需要回滚时先停止并禁用本轮 `ai-broker-rankings.timer`，恢复备份中的应用配套文件与旧dist；保留当前业务JSON，不用旧整库覆盖新增业务。恢复旧公开内容时先停同步，避免后续任务再次发布新数据。

## 最终上线记录

0.10.1已切换生产dist并重启原Web服务。上线时业务store字节哈希完全不变，无业务迁移。生产接口多来源Epoch270/LiveBench49/LCB28/AA8均200；LiveBench国模筛选13条；游客bootstrap与me/orders仍401。

最终测试：36项Node、5项新增榜单浏览器、14项既有改版浏览器、8项旧UI均通过。新增的页面revision轮询测试确认：数据更新后，已选来源、图表类型与折叠卡片均保持。

线上只读截图及真实视口核查在 [2026-10-22-rankings-screenshots](2026-10-22-rankings-screenshots/)；记录 [live-check.json](2026-10-22-rankings-screenshots/live-check.json)。Web服务active/running；同步服务Result=success、ExecMainStatus=0，日历计划每5分钟继续触发。

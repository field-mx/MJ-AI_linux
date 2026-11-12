# 样本估值曲线变更与验收

2026-11-12。用户明确批准样本口径后实施。结论：本子任务通过；仅本地候选，未上线/推送。全球全量估值不在批准后的本子任务口径内，其他数据缺口未据此宣称完成。

## 具体修改文件

| 文件 | 用途 |
| --- | --- |
| config/ai-valuations.json | 六家上市历史与两家未上市六条官方公告、日期/初始化点/来源白名单/范围署名 |
| server.mjs | 将来源配置交给现有landscape服务 |
| server/content/valuations.mjs | 严格历史表/官方投后句式解析，日到期/退避/304/策略校验，保留可靠记录 |
| server/domain/valuations.mjs | 兼容可选缓存验证、白名单公开字段，同日期完整合计，撤回/未来排除 |
| server/content/landscape.mjs | 复用现有锁和原子快照合并日核对，不改会议月核对 |
| server/domain/landscape.mjs | 公开样本图及明确范围的市值投影 |
| src/modules/learn-valuation-chart.js | 局部双图、独立量纲/空态/来源与点位详情、市场数值片段 |
| src/modules/learn-timeline-layout.js | 日期到同一横坐标及有记录年份范围 |
| src/modules/learn-experience-data.js | 过去并行读取原时间线和公开估值数据 |
| src/modules/learn-experience-controls.js | 曲线滚动缩放/点位弹窗/焦点，持焦撤回沿用已绘坐标后完整同步 |
| src/pages/learn-experience.js | 嵌入双图及来源、现在明确六家样本市值，保存已绘布局元数据 |
| src/styles/sections.css | 仅learn-experience局部图形/焦点/数值样式 |
| tests/content/valuations.test.mjs | 金融语义、日期/缺失/同口径聚合、缓存/撤回/退避/304与真实配置 |
| tests/frontend/learn-valuations.test.mjs | 同日坐标、分图、空窗/失败、来源与撤回标签 |
| tests/frontend/learn-three-eras.test.mjs | 过去新增必要公开读取与真实空态的既有断言 |

文档另包括本子任务spec/plan/handoff/review、project及learn-three-eras当前状态、learn-data-sources后续批准说明、docs/architecture/learn-three-eras.md。原社区/info/header/登录权限/任务与互动业务/数据库/数据接口契约/核心依赖未改；原SVG未暂存。API仅给已有landscape响应增加必要公开估值信息，原valuationSeries兼容保留，原请求方式不变。

## 实际验证

- 构建通过。474项现有回归全通过，0失败/跳过；最后无记录窗口移除重复零刻度另4项前端测试通过，不假称先前完整测试已经运行最后那一行改动。
- 最终真实采集10/12成功：六家公司市值及Anthropic四公告。OpenAI两页HTTP403，官方日期/值经原文人工核对与独立审查后作为带出处初始化，状态未自动核对，不冒充采集成功；固定公告池不宣称自动发现新融资。
- 工程真实Chromium：320/390/768/1440三时代无页面溢出；实际滚轮/箭头、两类点位和原事件弹窗、ESC焦点、撤回关闭并移除、撤回后实际503请求不复活、恢复通过。数据写入仅在工程专用2216临时库，finally恢复，不干扰用户11409。
- 独立代码VCR01官方2026融资公告前置post-money句式、VCR02已撤回标签优先、VCR03持焦局部撤回坐标一致均实际复验关闭。后续点位持焦横滚/resize及无记录隐藏零刻度增量通过。独立专项直接挂载真实renderer/controller的受控公开响应，不冒充整站或真实外网日周期。
- 独立用户仅访客真实UI：1440/768/390，21张截图+1空态补图均实看，曲线/单位/样本/缺口、两类点位详情、原事件关闭返回、滚轮、原独立入口和两个相邻主板块落地，覆盖内无持续阻断。极早加载首手滚轮曾无位移，稳定后复查正常，原观察保留不推断原因。未测试服务故障/全量空历史/外部数据真实性，不冒称用户覆盖。
- 最终预览14157：15项独立review SHA一致；164个源文件与dist/实际HTTP字节一致；158个源码文件与上版完全相同。独立用户所看公开内容扣除刷新元数据后与最终预览相同。交易/消息/公开社区/公开服务档案/案例等均0；2个原程序自动生成的isDemo账号及其服务者保留，不称真实业务事实。

## 证据及限制

工作区.artifacts/mijie1109/learn-data-sources-20261112中的valuation-code-review.md、valuation-reviewed-files.sha256.json（15项，清单SHA bf7831978298b0d258cc19d5b2f87303d5daf1d3c331c372cd7c9be845ac96d0）、valuation-user-review.md、valuation-regression-reviewed.log、browser/results.json、valuation-focus-and-withdrawal-result.json、valuation-integrity.json及final-valuation-*.png绑定上述结论。失败运行/未形成有效证据的整站synthetic专项未删，不计通过。

尚有限制：2009—2013无完整上市样本、两官方URL直取403，私人新轮次需纳入固定公告池。当前图用于有来源的AI历史资讯评论，保留CMC署名；不据此取得其他商业再利用授权。没有上线、真账号业务写入或依赖升级。

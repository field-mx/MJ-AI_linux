# 0.17.0-dev.9 (unreleased)

Refocus AI timeline on 12 public-facing breakthrough stories since the 1990s, including the AlphaGo match, Sora and Seedance 2.0. Explain what happened, why it mattered and the everyday relevance, with public reporting and event-specific diagrams. Archive the prior technical catalog; explicit backed-up local reselection withdraws only untouched imports and preserves manual work/history. No production deployment.

# 0.17.0-dev.8 (unreleased)

Add 78 primary-source popular-science timeline entries across key technologies, AI concepts and company models. Each card explains use and limits with a labeled teaching diagram; date precision, source links, category/company/year/search filters and pagination remain shareable. Explicit local-only catalog import is backed up, idempotent and preserves withdrawals and manual work; no synthetic staff approval and no production migration.

# 0.17.0-dev.7 (unreleased)

Fix desktop navigation inheriting the legacy sidebar icon grid and overflowing labels; consolidate header breakpoints, bound desktop search width, preserve mobile bottom navigation. Verify real text bounds, control separation and route clicks across nine viewport/DPI scenarios. Local preview only; no production deployment.

# 0.17.0-dev.6 (unreleased)

E: invited community experience/work/question posts, reviewed public snapshots, shared direct comments, private reply notifications, public discussion links and grouped search. Revocable/expiring qualifications, report governance reasons, alias normalization, session-expiry draft recovery and responsive operator navigation. Candidate only; no production deployment.

# 0.17.0-dev.5 (unreleased)

D: structured tutorials/works, live authorized-case and recruiting-task links, private reference validation. Independent case review, published snapshots, explicit consent revocation/renewal and version history. 170 Node regressions and real isolated tutorial/case browser workflows verified.

# 0.17.0-dev.4 (unreleased)

C: operational content workbench, original/source drafts, independent review, published snapshots, version conflicts, restricted previews/history and withdrawals. Sourced/date-validated timeline. Classification concurrency protection and original-image-only details. 165 Node regressions and isolated two-operator browser workflow verified.

# 0.17.0-dev.3 (unreleased)

B: persistent article/case comments, replies, reporting, account limits and moderation. Stable legacy case identity, consent withdrawal, durable migration, deletion terminal state, login recovery and pagination-race protection. 160 Node tests plus isolated desktop/mobile browser flows verified.

# 0.17.0-dev.2 (unreleased)

A2: grouped search with per-group pagination, task synonyms and relevance, explainable recommendations, minimal anonymous telemetry and operator metrics. Automatic retention, durable verified-fact deduplication. 151 Node regressions passed; desktop/mobile search verified.

# 0.17.0-dev.1 (unreleased)

A1: independent portal sections, content taxonomy and operator corrections, stable content identities, legacy visibility and withdrawal safety. Windows build/static serving compatibility. Verified: 143 Node tests, 6 Python tests, desktop/mobile Chrome. No production deployment.

# 更新日志

网页版本号以 `package.json` 为准；发布日期与仓库同步日期分别记录。

## 仓库同步 — 2026-11-04

- 同步已上线的 0.13.0—0.16.0 源码、公开来源配置、厂商标识、自动测试及各版本发布说明；网页版本保持 0.16.0。
- GitHub 仓库已更名为 `field-mx/MJ-AI_linux`，同步更新 README 的克隆地址与本地远端。
- README、内容来源与部署说明统一为当前行为：Node.js 最低 24.0、资讯分钟检查与原报道图片、榜单北京时间 00:00／12:00 更新、AA 公开页面与人工归档分别标注。
- 补充单实例 SQLite 合同与交易资料备份、可信站点 Origin、支付待开通和后续机构接入要求；公开文档不包含实际管理员邮箱。
- 排除账号、消息、订单、SQLite 运行库、私有附件、SMTP、密钥、构建产物和内部验证报告；保留原运行数据及现网服务。
- 在不含生产数据的独立副本完成生产／候选构建、133 项 Node 测试（无失败或跳过）、6 项 Python 图片采集测试；验证全新副本初始化重复执行不覆盖已有文件。
- 本次仅同步 Git 与文档，不重新部署或重启服务；不改写旧提交历史。

## [0.16.0] — 2026-10-29

- 新增交易中心和单阶段合同工作台：范围、价款、交付清单、验收、期限和成果权利；双方确认相同版本，修改后重新确认并保留可读历史。
- 独立SQLite事务库与私有项目资料，不覆盖既有业务库；交付说明、文件、验收授权、退款与争议记录按状态校验。
- 明确支付待开通，禁用旧模拟付款；未付款不能正式交付或验收，不伪造托管或资金结果。
- 修复重复机构事件入账、旧版本价格确认、示例人物误作为交易方、取消后无法重签及流式请求／删除竞态。
- 保护有关联交易的任务不被硬删除，文件按授权仅供附件下载；后台权限隔离，指定管理员须真实验证邮箱后使用。
- 真实支付适配、机构回调及对账Worker按用户确认留待签约后接入；目前无真实收付能力。

## [0.15.2] — 2026-10-27

- 资讯卡片改用对应报道封面或正文配图，取消生成配图对原图的覆盖及失败兜底；图文列表在分页前排除无可用原图的报道，保留既有详情入口。
- 分来源提取原站图片：识别并排除网站 Logo、头像、二维码与站点通用分享图；对需原文 Referer 的图片站使用正常原文请求。
- 服务端将原图原始字节缓存至独立公开图片目录，保留原文、图片出处、作者及已有许可；未核实再分发许可的图片如实记录，不伪造授权。
- 图片采集按预置 HTTPS 域名限制、禁跳转，限制文件大小、图像尺寸、并发、批量和超时；校验格式、校验和及精确文章关联，失败六小时后重试，缓存丢失时及时重取。
- 本地图片提供独立只读 GET/HEAD 接口、正确 MIME、不可变缓存与 ETag，详情标注图片出处；加载异常显示状态并保留阅读链接，不恢复生成图。
- 图片采集接入现有每分钟自动／手动刷新与原子发布，额外保护下载期间的编辑变更，保留真实业务数据。

## [0.15.1] — 2026-10-27

- 修复手机端顶部背景滤镜改变固定导航参照，导致导航遮住搜索框的问题；导航恢复固定于屏幕底部。
- 搜索检查增加真实命中验证，确保居中和大字号之外，也能看见、点击和输入。

## [0.15.0] — 2026-10-27

- 全站搜索居中并放大，宽屏18px、手机16px；中等屏幕独占一行，保持链接无下划线。
- 调研头条、搜狐实际公开页面，以及X和Instagram官方信息流说明；优化推荐／AI资讯工具栏、统一重点报道图片比例、能力标题与作者来源层次，详情结构保持原样。
- 接入量子位、少数派、InfoQ、宝玉公开RSS，按AI主题和中文内容筛选，保留原题、作者、原文链接和来源日期，发布短摘要及应用看点。
- 新增刷新按钮与服务端每60秒采集；后台条件请求、并发合并、5秒重复操作保护，手动刷新后重新计时。页面每分钟同步，输入及登录期间延后重排。
- 采集任务共享进程锁，避免与半日榜单写入冲突；失败保留旧内容，损坏缓存不影响服务启动、不覆盖原文件。
- 刷新接口只允许本站POST与预置来源，不接受任意网址；真实账号、任务、会话与订单无迁移。

## [0.14.4] — 2026-10-27

- 发现AI底部榜单改成全球模型、国模两张厂商柱状图，横轴为厂商，纵轴为代表模型能力；统一来源与刻度。
- 每家厂商选取当前公开来源成绩最佳的模型，标注模型名、分数、厂商Logo、来源和时间，支持点击柱子进入对应榜单。
- 去掉全站文字下划线与发现AI标签的下划线指示，保留悬停、选中背景和键盘焦点反馈。
- 修复SVG链接进入站内路由的兼容问题；手机图表支持横向滚动。

## [0.14.3] — 2026-10-27

- 综合与用途榜单的模型名称移到各自圆点旁，长名称换行，密集位置自动避让，保留真实点坐标。
- 拉大厂商图表配色差异，补齐公开榜单厂商固定颜色，筛选后保持同公司同色。
- 保留前三家公司各一条模型线、重叠点透明度及鼠标／触控／键盘查看详情。

## [0.14.2] — 2026-10-27

- 6个行业×3种任务类型各新增2条演示任务，共36条，附需求说明、参考预算、交付与技能标签。
- 演示与真实任务明确标识，支持现有分类、关键词及预算筛选。
- 演示详情可预填新的用户需求；用户确认发布前不生成真实任务，演示不能建立真实会话和订单。

## [0.14.1] — 2026-10-27

- 找人落地改为一级行业与二级任务类型筛选，上方新增“全部任务”；行业入口不再跳转介绍页。
- 搜索、预算、排序、分页保留行业和类型，清除二级筛选保留行业。
- 发布任务可选择所属行业，当前行业自动带入，历史任务只读归类且不覆盖业务记录。
- 去掉“三步整理我的想法”的下划线，保持原有配色和布局。

## [0.14.0] — 2026-10-27

- 散点图为每个点常显模型名及引导线；柱图模型名称旁显示本地公司 Logo。
- AA 公开页面自动采集当前展示模型及财务会计、战略运营、法律、医疗、工程、经济等真实专项指数；不执行原站脚本、不拼接不同配置成本。
- AI 榜单每天北京时间00:00和12:00同步。失败保留原有缓存，准确显示检查与成功时间，保留人工归档作为备选。
- 第三部分改为自选模型对比，支持独立搜索、分页、选择2–4个模型、内嵌对比表、差异筛选、CSV及按选择发布任务。

## [0.13.1] — 2026-10-26

- 按最新澄清修正连线：按公司分组，选择具备至少两个有效点且最高成绩领先的三家公司，各自模型连成一条线，总计三条，不跨公司连线。
- 综合及用途图统一规则，线条沿用厂商颜色；不足三家可连线时按真实数据展示数量。

## [0.13.0] — 2026-10-26

- 厂商使用固定、明显区分的颜色，机构别名统一，同公司跨来源与范围保持同色。
- 折线仅连接当前榜单成绩前三名中具备横轴数据的模型；其余仅为散点，不再连接各厂商全体前沿。
- 重叠点按排名渐淡并以外环表示，保留原始坐标；支持鼠标、键盘和手机打开同位置模型详情。
- 综合榜单下新增编程、科研分析、办公自动化等用途排名，采用大关系图和三张专项柱状图，专项来源可独立选择。
- 图像、视频、语音尚未接入专项评测时明确显示缺失，不以语言模型综合分数填充。
- 切换用途时保留阅读位置，沿用全局国模范围与关键词。

## 仓库整理 — 2026-10-26

- 将当前已发布的 0.12.0 源码、公开来源配置、设计记录和测试纳入版本管理。
- 重写 README，补充部署、开发、数据来源与当前能力边界。
- 新增 `npm run setup`，只创建缺失的业务库和空内容缓存，不覆盖运行数据。
- 自动测试使用独立空白业务样本，不再从生产业务库复制真实身份与消息。
- 停止跟踪业务数据库、运行日志与构建产物；排除 SMTP、验证码、附件、历史构建备份及本地路演交付物。
- 全新副本验证：初始化重复运行不覆盖文件、构建、73 项代码测试、21 项浏览器用例，以及图片／文件／服务控制检查通过。
- 本次不更改网页版本、不重启现网服务。历史提交仍可能含旧业务库；本次未改写远端历史。

## [0.12.0] — 2026-10-25

- 发现 AI 首屏大字调整为「AI能做什么？」。
- 主导航「选 AI」改为「AI榜单」，直接进入榜单；首屏大字为「哪些AI好用？」。
- 按 4701/4702 草图采用一大三小布局：智能—成本关系与厂商前沿、智能排行、输出速度排行、单任务成本排行；支持发布日期视图。
- 全球／国模、数据来源和搜索直接可见，保留高级多来源评测、原始表格、CSV、模型库及模型对比。
- 更新 AA 的 19 条人工公开节选，保留同配置的速度和单任务成本；注明日期和节选性质，不推算缺失数据。
- 提供悬停与键盘数值提示、移动端图表内部滚动，以及低饱和配色。
- 发布验证：73 项代码测试、19 项浏览器用例通过，并完成线上四图数值与交互核验。

详见 [0.12.0 发布记录](docs/releases/0.12.0-leaderboard/release.md)。

## [0.11.8] — 2026-10-25

- 将「先找到一件想交给 AI 的事」整体从发现 AI 移至任务广场最上方。
- 保留需求整理、行业入口、原样式及既有发布流程。

## [0.11.7] — 2026-10-25

- 发现 AI 栏目精简为「推荐」「AI资讯」。
- 配置五类本地主题编辑封面，明确标识「AI生成 · 编辑配图」，保留详情中的已审核原图与出处。
- 支持 WebP，优化资讯卡片图片及推荐排序。

## [0.11.6] — 2026-10-25

- 找人落地统一为任务广场，取消接单／发单子导航、服务者目录与重复推荐任务区。
- 保留真实任务搜索、分类、预算、排序、收藏、联系及发布；兼容旧链接。

## [0.11.5] — 2026-10-25

- 以「觅解 AI · 一站式 AI 资讯与需求解决平台」组织品牌与用户旅程。
- 优化路演首屏构图、标题、留白、导航、模型卡片与对比页布局。

## [0.11.3] — 2026-10-24

- 登录注册与门户统一配色，聊天采用左联系人、右会话的桌面布局。
- 优化手机联系人返回、发送按钮、中文输入法回车、会话草稿与轮询滚动体验。
- 增加卡片悬停、键盘焦点和减弱动画支持，保留真实文字／图片／文件交流。

## [0.11.2] — 2026-10-23

- 参考 Artificial Analysis 调整为白灰、石墨黑和灰绿的低饱和视觉体系。

## [0.11.1] — 2026-10-23

- 实现资讯、模型选型与比较、需求整理、服务资料、案例与真实消息的门户交互。
- 将只读示例与正式用户操作分离，保留来源、日期和缺失指标说明。

## [0.10.1] — 2026-10-22

- 加入 Epoch ECI、LiveBench、LiveCodeBench 多来源排名，保留 AA 人工快照。
- 支持同源条形图、雷达图、成本散点图、CSV 和公开来源定时检查。

## 早期版本

- 实现邮箱注册登录、需求发布、聊天、附件、报价与订单演示等基础能力。
- 早期仓库面向 Windows 单机运行；现有启动脚本仍保留，部署步骤以当前文档为准。

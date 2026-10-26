# AI_Broker AI 资讯 + 任务市场 Implementation Plan

> **For agentic workers:** 本文只在所有者批准设计文档后执行。按任务逐项实现；可采用 superpowers:executing-plans，自主实现并在结束时独立审查。只有明确获准并行时才用 subagent-driven-development。原审核复选框保留作计划；当前实际执行结果以 execution-log.md 为准。

**Goal:** 在保留现有视觉、账号、聊天和订单能力的基础上，实现 AI 资讯/榜单/模型选型与分类任务市场两条主流程。

**Architecture:** 保留原生 ES modules 与 Node HTTP。内容域使用独立只读发布快照与采集适配器；业务域继续现有 JSON 存储并统一 mutation。新增公开 DTO 接口与游客路由；已有私有功能保持鉴权并改为精确实体路由。

**Tech Stack:** HTML/CSS/JavaScript ES modules、Node.js（当前机器提供 24.21.0；不得引入 Node 24 独有 API 后仍声称支持 Node 20）、JSON、现有 Python/Firefox WebDriver 回归。RSS 若需要，只增加经核实并锁定版本的一个解析依赖。

**Spec:** [01-页面与交互规范.md](01-页面与交互规范.md)；数据与路径绑定 [03-数据源与接口契约.md](03-数据源与接口契约.md)。审核决议在 [00-审核与交接.md](00-审核与交接.md) A01—A10 上记录。它们是本计划的输入，不可只读本计划。

## Global Constraints

- 用户已于 2026-10-22 明确授权执行并更新网站；原“仅计划”状态解除。实际范围与上线结果见 execution-log.md。
- 批准后仍保留紫色主题、字体、图标、圆角、登录背景和按钮对比度；只做信息结构需要的布局调整。
- 已确认首版不含用户发帖/评论；不新增原生 APP、真实支付或站内模型付费调用。
- 保留现有未提交改动；禁止 git reset/clean 覆盖工作区，禁止 reset-demo 清生产数据。
- 不重建 user/task/room/order id；不删除上传文件、私钥、会话或订单。
- 首次浏览 P01 是公开内容；私有 bootstrap、邮箱目录、会话、订单、简历不得对游客放行。
- 模型数据、价格、排名必须有来源和时间；demo/manual/stale/unavailable 与 live 明确区分。
- 测试用 DATA_PATH/CONTENT_DATA_PATH 和独立端口；不用 4173 的运行服务做写入测试。
- 每项完成都提供文件、验证命令、退出码和材料；产品代码按测试先失败再修复的循环推进。
- 新模块通过 ES module import 引入，不全量替换应用；源码在 src，最终构建复制到 dist，禁止只改 dist。

## Review Focus

1. 游客入口变更是否泄露邮箱目录、房间、订单或简历；私有跳转是否只允许站内有效对象。
2. 内容采集与任务/消息同时运行时是否覆盖业务数据；失败/空返回是否破坏有效快照。
3. 价格混单位、来源混分数、配置错配、未知数据补零是否造成虚假筛选结果。
4. 从资讯/对比到发布、登录取消/恢复、返回列表时是否丢条件/草稿或跨账号串状态。
5. qa 分类、旧 expert 数据、旧路由、多订单同任务和手机订单动作是否完整兼容。

以上均列入对应任务的测试，不以单纯截图替代行为验证。

## 0. 执行阶段与依赖

```text
T00 基线/测试隔离
  → T01 数据定义、存储与迁移
  → T02 公开/私有读写 API
  → T03 导航、游客、登录恢复、共用组件
      ├→ T04 资讯与行业应用
      ├→ T05 榜单、模型筛选与对比
      └→ T06 任务市场
  T03+T04+T05+T06 → T07 发布草稿与转化
  T02+T03+T06+T07 → T08 消息/订单/我的适配
  T01+T02 → T09 真实来源接入与调度准备
  T04—T09 → T10 完整验收与独立审查
  T10 → T11 交接与部署准备（是否部署另取明确授权）
```

**M1**：T00—T08 完成后交互预览；所有人工/演示数据显式标识。**M2**：T09—T10 真实来源与故障/来源时间验收完成。两者不能互相替代。T09 可在接口稳定后提前核验来源，但不得擅自改动其他任务负责的数据契约。

下述新文件名为约定目标。开始前若仓库已出现同职责文件，优先扩展它，在任务记录中说明路径映射；不要造两套业务实现。

## T00：记录基线与建立隔离测试基础

**Files**：新增 `tests/helpers/test-server.mjs`、`tests/fixtures/redesign/`；新增本地执行记录 `docs/redesign/2026-10-22-ai-community-marketplace/execution-log.md`（获批实施后才创建）。读取现有 scripts/test-*，本项不改产品行为。

**Interfaces**：`startTestServer({businessFixture,contentFixture,production=false}) -> Promise<{baseUrl,paths,stop}>`。每实例独立临时目录/端口，stop 等待进程退出再清理。helper 使用当前 process.execPath，Python 测试显式用 NODE_BINARY。

- [ ] 核对批准文档版本/A01—A10，读取 AGENTS.md、git status 与已有差异；记录哪些修改不是本轮引入。
- [ ] 记录 src/server/data/dist 摘要和当前视觉截图，备份 store、uploads、avatars、内容数据（如有）；任何备份不得写入公开 src/dist 或提交敏感信息。
- [ ] 确认现有运行服务的模式/端口/构建方式；只读核对，不停止。
- [ ] 为 helper 写测试 `parallel_instances_are_isolated`：两个测试服务修改各自任务后互不可见，测试前后生产文件摘要相同。先失败，再实现 helper。
- [ ] 在测试副本运行现有 image-chat/file-chat/server-control 和 8 项 UI 回归，记录基线。历史 test_demo.mjs 依赖 Windows Chrome，不能拿它的环境错误假称产品回归失败或忽略不报。
- [ ] 保存桌面/手机的当前主题与登录按钮状态作为视觉边界。浏览器视口用 innerWidth 实测，后续 375px 测试不能仅以外窗宽度报告。

**Verify**：`node --test tests/helpers/test-server.test.mjs`；现有三个 Node 脚本及 `NODE_BINARY=<当前node绝对路径> python3 scripts/test-ui-regressions.py`。预期全部成功；基线不绿先说明实际失败，不删除用例。

**Deliverable**：可重复的隔离环境、基线记录；不得提交任何真实密码哈希、密钥、简历和聊天附件。

## T01：领域规则、JSON 存储和兼容迁移

**Files**：新增 `server/domain/task-category.mjs`、`server/domain/content-schema.mjs`、`server/domain/model-selection.mjs`、`server/storage/business-store.mjs`、`server/storage/content-store.mjs`、`scripts/migrate-task-categories.mjs`；定向修改 `server.mjs` 的 read/write 调用；测试 `tests/domain/*.test.mjs`、`tests/storage/*.test.mjs`。

**Interfaces**：

```text
normalizeTaskCategory({category?,lane?}) -> {category,legacyLane}
migrateTaskCategories(store,{dryRun}) -> {store,report,changedCount}
mutateBusinessStore(mutator) -> result
readPublishedContent() -> validated ContentSnapshot
publishContentSnapshot(snapshot,{targetPath,expectedRevision}) -> PublishResult
selectModels(models,offers,rankings,query) -> {items,total}
resolveRankingSnapshot(content,query) -> {snapshot|null,resolvedSourceId|null,reason}
```

类型字段严格采用 03。mutation 的 mutator 是同步函数；调用前完成请求体/上传读取，进入时读取最新业务数据；不能跨 await 持有旧 store 后覆盖。

- [ ] RED：`maps_expert_to_project_and_preserves_ids`；qa 不落入 expert；冲突 category/lane→400；未知旧 lane 留原值并出报告。
- [ ] RED：`migration_is_idempotent_and_dry_run_does_not_write`；fixture 含用户、房间、消息、订单、专业资料，迁移后除映射字段外一致。
- [ ] RED：并行提交消息与任务不丢任一写入；损坏候选 content JSON 不覆盖旧快照；两采集 writer 同时发布时恰一个获得锁。
- [ ] RED：价格未知不等于0；每 token→每百万只转换一次；USD/CNY 不混；两家互补低价不能拼成合格 offer。
- [ ] RED：同名不同版本/配置不合并；图像输入但无输出不能匹配绘图；无独立后端/科研榜不改名伪造。
- [ ] GREEN：实现以上纯规则和存储边界；业务写入统一调用，不重写密码、加密算法和订单状态语义。
- [ ] 为迁移 CLI 提供 `--dry-run --input <副本> --output <新副本>`；输出差异报告；默认不改生产 store。回滚读取原备份，不重建 id。
- [ ] 用 fixture 得到 `schemaVersion=2` 的业务副本和 `contentSchemaVersion=1` 内容副本。schemaVersion 缺失视为旧版；不兼容新版本拒绝写入。

**Verify**：`node --test tests/domain/*.test.mjs tests/storage/*.test.mjs`；迁移对同一测试副本连跑两次第二次 changedCount=0；已有附件测试仍绿。

**Deliverable**：可审查的迁移报告、规则用例、无数据丢失证据。

## T02：公开 DTO 与受保护 API

**Files**：新增 `server/http.mjs`（抽取同一个 HttpError/sendJson，避免不同 instanceof）、`server/routes/public-content.mjs`、`server/routes/public-tasks.mjs`、`server/routes/private-tasks.mjs`；修改 `server.mjs` 挂载顺序；测试 `tests/api/public-content.test.mjs`、`tasks.test.mjs`、`authorization.test.mjs`。

**Interfaces**：

```text
handlePublicContent(req,res,url,context) -> Promise<boolean>
handlePublicTasks(req,res,url,context) -> Promise<boolean>
handlePrivateTasks(req,res,url,{user,storeAccess,...}) -> Promise<boolean>
toPublicTask(task,publisher) -> PublicTaskDTO
parseListQuery(searchParams,kind) -> validated query
```

boolean 表示是否已处理响应。context 提供存储只读函数/序列化、可选用户识别，不向客户端暴露；未匹配才走现有路由。新公共路由必须在 requireAuth 前，旧 bootstrap 的鉴权保留。

- [ ] RED：游客 news/models/rankings/tasks 读成功，但 bootstrap/messages/orders/resume 与非公开头像仍拒绝。
- [ ] RED：PublicTaskDTO 精确字段 allowlist，没有邮箱、密码、公钥、roomIds；另一用户不能查本人管理接口。
- [ ] RED：`/models/compare`、`/tasks/recommended` 不被 `/:id` 吞掉；不存在 id→404，未知枚举/NaN分页→400。
- [ ] RED：推荐先用同样的 q/category/预算硬过滤；qa 搜索结果和推荐均不混入 project；个性化结果不得公共缓存。
- [ ] RED：POST 分类/预算/长度异常失败且不写数据；同 buyerId+requestId 相同请求去重、不同请求409；关闭任务幂等且不删除订单/附件。
- [ ] GREEN：实现 03 所列 HTTP 契约；列表统一 items/total/page/pageSize/meta。公开数据无隐式 fetch 上游动作。
- [ ] 关闭新联系但允许返回既有会话；邀请路径与主动接单路径使用相同规则。订单行为保持原有语义。

**Verify**：`node --test tests/api/*.test.mjs`；检查真实 HTTP 状态与响应，不只测试 mock 或源码字符串。

**Deliverable**：以隔离数据启动即可调用的新 API、公开/私有边界证明。

## T03：全站路由、游客首页与共用组件

**Files**：新增 `src/modules/router.js`、`api-client.js`、`session.js`、`shared-ui.js`、`client-storage.js`；定向修改 `src/app.js`、`src/index.html`；布局样式写入 `src/styles.css` 中新的明确作用域；测试 `tests/frontend/router.test.mjs` 与 `scripts/test-redesign-ui.py`。

**Interfaces**：

```text
parseRoute(search) -> Route
navigate(route,{historyMode='push',returnState=null}) -> void
restoreNavigationState(historyState) -> void
requireLogin(intent) -> Promise<{status:'authenticated'|'cancelled',user?}>
consumePendingIntent(user) -> Promise<void>
renderSharedShell({route,user}) -> void
renderSourceFooter({sourceStates,sourceRefs}) -> HTMLElement
renderFloatingActions({route,context}) -> HTMLElement
```

Route、intent 字段采用 01/03；现有登录提交/验证码能力复用，session 模块只负责新入口和恢复。公开加载不得调用需要当前用户的 renderAccount/renderProfile。

- [ ] RED：空 URL 无登录弹窗地进入 P01；登录后的默认入口也为 P01；旧 market lane 仍映射正确。
- [ ] RED：登录取消回原页并保留条件；登录成功导航意图消费一次；外部 returnUrl、失效 id、上一账号意图不可执行。
- [ ] RED：连续切换 route 后旧请求不覆盖新页；返回恢复条件/页码/位置；未知路由不循环。
- [ ] RED：两个主入口、顶部搜索作用域、账户订单入口、三项浮卡片固定顺序、移动四项导航可操作；无 APP 配置诚实显示未上线。
- [ ] GREEN：先落地壳层及可测页面容器，各业务页面后续按 page id 逐项接入，不堆新巨型 if/else。
- [ ] 调整当前 authModal 的全局禁止取消行为：公开页上允许关闭/ESC回原页；受保护导航被取消时返回其公开来源，而不是留下空白私有页面。保持验证码步骤和按钮颜色不变。
- [ ] 保留 D01 当前紫色登录背景和按钮样式；页面内新增样式不得污染 .auth-tabs 和现有聊天组件。
- [ ] 未登录不启动 4 秒私有 bootstrap 轮询；游客若保留设备监控 SSE，只发送连接状态，不引入账户数据。

**Verify**：`node --test tests/frontend/router.test.mjs`；`python3 scripts/test-redesign-ui.py NavigationAndAuthTests`。验证 innerWidth 与页面没有横向溢出，浮卡片不覆盖按钮。

**Deliverable**：真实可导航的壳层和可继续操作的登录流程。

## T04：资讯首页、资讯详情与行业应用

**Files**：新增 `src/pages/info.js`（P01/P02/P14）、`src/modules/content-api.js`；修改必要模板；测试 `tests/frontend/info.test.mjs`、UI `InfoTests`。

**Interfaces**：

```text
renderInfoPage({route,contentApi,onNavigate,onCreateDraft}) -> PageController
renderArticlePage({...}) -> PageController
renderIndustryPage({...}) -> PageController
PageController.dispose() -> void
```

dispose 负责请求取消、监听器和定时器；PageController 为统一页面生命周期契约，后续页面同样遵循。

- [ ] RED：P01 首屏有最新资讯、榜单预览、选型入口、六行业入口；来源失败只影响其模块，不遮全页。
- [ ] RED：新闻按原文日期降序，无日期不排成今天；原文/标题/收藏点击互不串触发；危险 HTML 当文本显示。
- [ ] RED：行业/文章发布按钮生成正确 context 草稿，用户文字不被模板覆盖。
- [ ] GREEN：按 01 P01/P02/P14 的模块顺序实现；摘要与编辑解读分别标注；版权受限记录只有摘要与原文链接。
- [ ] 给六类行业各准备至少一条明确标注为平台编辑的示例，并附参考或清晰标为示例，无虚构数字效果。
- [ ] 资讯/模型收藏使用新账户隔离键，任务收藏旧键不被重置。

**Verify**：`node --test tests/frontend/info.test.mjs`；`python3 scripts/test-redesign-ui.py InfoTests`；人工按 J01/J04 走通。

**Deliverable**：资讯与行业转化旅程，不仅静态首页。

## T05：榜单、商品式选型、模型详情与对比

**Files**：新增 `src/pages/rankings.js`、`src/pages/models.js`（P04/P05/P06）、`src/modules/model-filters.js`、`compare-selection.js`；测试 `tests/frontend/models.test.mjs` 与 UI `ModelSelectionTests`。

**Interfaces**：

```text
parseModelFilters(route) -> ModelQuery
serializeModelFilters(query) -> URLSearchParams
setComparisonIds(ids) -> {ids,rejectedIds}
toggleComparison(modelId) -> {ids,reason?}
renderRankingsPage(context) / renderModelsPage(context)
renderModelPage(context) / renderComparePage(context) -> PageController
```

- [ ] RED：同组 OR/不同组 AND；未知价格被预算约束排除；any 计价方式不能按价排序；换筛选重置page不清对比。
- [ ] RED：国模含已核实 CN，全球含国模；auto 只解析一个来源；源/维度/版本不匹配时不拼榜。
- [ ] RED：frontend/backend/research/image 证据各遵从03；“暂缺独立榜单”可见；不渲染随机90分或0补齐。
- [ ] RED：重复模型只存一次；第5项拒绝并保留前4；2—4项可比较；失效 id 不替换成其他模型。
- [ ] RED：URL复制/刷新恢复筛选与对比；详情返回原筛选；来源页脚与当前指标一致。
- [ ] GREEN：实现 P03—P06 全部按钮；筛选服务端权威，前端只序列化/展示，不另算一套不同推荐。
- [ ] 模型报价逐 provider/config 展示，缺价显示未知；官网入口不在本站假装可直接调用收费模型。

**Verify**：`node --test tests/domain/model-selection.test.mjs tests/frontend/models.test.mjs`；`python3 scripts/test-redesign-ui.py ModelSelectionTests`；J02/J03。

**Deliverable**：价格与能力有解释、过滤结果可复现的选型工具。

## T06：重排任务市场及任务详情

**Files**：新增 `src/pages/market.js`（P07/P08）、`src/modules/task-api.js`；修改任务相关旧模板及布局；测试 `tests/frontend/market.test.mjs` 与 UI `TaskMarketplaceTests`。

**Interfaces**：`renderMarketPage(context) -> PageController`；`renderTaskPage(context) -> PageController`；taskApi 的方法只对应03已有契约；公开任务 DTO 与私有管理状态不能共用未过滤的 bootstrap。

- [ ] RED：任务大厅有顶部搜索、右上资料订单、接/发标签、左分类右推荐、下方全部任务，顺序不因旧 workspace 三阶段残留改变。
- [ ] RED：quick/project/qa 均能筛选与深链进入；搜索/预算改变同时约束推荐和列表；无结果不静默忽略条件。
- [ ] RED：游客接单列表可见，publish 管理仅本人；本人的卡片不能联系自己；关闭任务保留已有协作入口。
- [ ] RED：卡片收藏/联系不触发父级详情；详情按 task id，不回退到列表第一项；返回条件与位置保留。
- [ ] GREEN：实现 P07/P08；移除市场中的“挑人才/去沟通”强制步骤，合作统一进入 P10。
- [ ] 分类在小屏折叠/横排，推荐和全部仍分别可见；不引入整套黄黑购物视觉。

**Verify**：`node --test tests/frontend/market.test.mjs tests/api/tasks.test.mjs`；`python3 scripts/test-redesign-ui.py TaskMarketplaceTests`；J05/J06/J10。

**Deliverable**：可搜索、分类、查看详情与管理的任务市场。

## T07：发布草稿、来源转化与幂等提交

**Files**：新增 `src/pages/publish.js`、`src/modules/task-drafts.js`；修改 `src/modules/session.js` 的恢复分支；测试 `tests/frontend/drafts.test.mjs`、API tasks、UI `PublishingTests`。

**Interfaces**：

```text
createDraftFromContext({kind,ids,existingDraft?}) -> TaskDraft
saveTaskDraft(userId,draft) -> {saved:boolean,reason?}
loadTaskDraft(userId,draftId) -> TaskDraft|null
validateTaskDraft(draft) -> {valid,fieldErrors,payload?}
submitTaskDraft(draft,{requestId}) -> Promise<CreatedTask>
```

requestId 在一次编辑提交重试间保持；明显改成另一次任务后生成新 requestId。失败请求不标成功、不清空草稿。

- [ ] RED：文章/行业/单模型/对比四入口带正确 context；无登录先暂存，再恢复同一内容。
- [ ] RED：取消登录、提交失败、返回取消、刷新、来源下架、本地存储异常都不误发布；不同账号不看彼此草稿。
- [ ] RED：空白标题/超长说明/负预算/NaN/多于8标签无效；qa 成功后仍是 qa；两次提交只建一项任务。
- [ ] RED：7天过期给出提示；移除来源不删除手工说明；关闭弹层/ESC 不等于放弃编辑。
- [ ] GREEN：完成 P09/D05 与相关登录恢复，成功后进入新 P08，不停留在仅 toast 的发布状态。

**Verify**：`node --test tests/frontend/drafts.test.mjs tests/api/tasks.test.mjs`；`python3 scripts/test-redesign-ui.py PublishingTests`；J04。

**Deliverable**：从资讯选型到任务发布的完整转化链。

## T08：消息、订单、个人区接入新结构

**Files**：定向拆分/复用 `src/app.js` 中既有渲染，可新增 `src/pages/rooms.js`、`orders.js`、`profile.js`；复用加密工具，不另写算法；修改 UI 测试选择器但保留原行为断言。

**Interfaces**：新页面均返回 PageController；room/order/task id 明确区分。`openTaskConversation(taskId,chatMode)` 返回真实 roomId；新导航使用 `data-action=select-order` 与 `data-action=advance-order` 分开。

- [ ] RED：任务详情→会话→报价→精确订单→对应会话闭环；两张历史订单可属于同一任务但各自定位正确。
- [ ] RED：买卖双方状态推进角色不变；手机点推进不被列表委托捕获、不跳离当前详情。
- [ ] RED：普通消息换设备可读；私密消息/图片/文件仅以原设备私钥读取；匿名/第三人禁止访问；私密模式不安全HTTP禁用。
- [ ] RED：头像、简历、专业展示、账户资料、通知关闭重开、每区6条展开收起/换账号重置继续有效。
- [ ] GREEN：完成 P10/P11/P12/P13；公开页不触发合作模块私有轮询；dispose 后不继续写已离开页面 DOM。
- [ ] 新任务关闭只停止新联系，已有房间、附件和订单仍可读；保持“模拟托管”说明，避免误导真实收付款。
- [ ] 更新现有 scripts/test-ui-regressions.py 使其适配新导航：原注册验证码、对比度、通知、订单id、移动推进、展开重置断言必须仍在。

**Verify**：`python3 scripts/test-ui-regressions.py`；`python3 scripts/test-redesign-ui.py CollaborationTests`；已有 image-chat/file-chat/server-control；J07/J11。

**Deliverable**：信息结构变化后现有合作能力无退化。

## T09：真实数据适配器、导入与定时执行准备

**Files**：新增 `server/content/sources.mjs`、`fetch-source.mjs`、`normalize.mjs`、`adapters/github-releases.mjs`、`adapters/artificial-analysis.mjs`、`adapters/feed.mjs`、`adapters/manual.mjs`；`config/content-sources.json`；`scripts/ingest-content.mjs`、`scripts/import-content.mjs`；测试 `tests/ingestion/*.test.mjs`。OpenRouter、HF 模型等根据审核来源配置复用结构，不能预设其 API 权限。

**Interfaces**：

```text
fetchSource(source,{fetchImpl,clock,credentials}) -> RawSnapshot
normalizeSource(raw,source,{modelAliases}) -> ValidatedBatch
mergeContentSnapshot(previous,batch) -> CandidateSnapshot
runIngestion({sourceIds,outputPath,dryRun,clock}) -> RunReport
importManualSnapshot(file,{sourceId,outputPath,dryRun}) -> RunReport
```

- [ ] 源逐项核对官方接口、许可/署名、凭据方式、字段、单位、分页与速率；更新03里的核实状态与日期。未核实的保持 disabled，不凭“网页能看”就开爬。
- [ ] RED：有效国内/国外 fixture 正确映射；原文日期/抓取日期分开；原日期未知不变今天；URL去重/分页边界/不合法XML都可控。
- [ ] RED：AA或其他价格源的单位换算准确；同名不同配置不误配；版本变化不覆盖旧版本；未知映射不上榜单详情错误模型。
- [ ] RED：429/超时/重定向私网/超大响应/异常空数据保留旧快照；重试有上限；客户端无法看密钥或触发任意代理。
- [ ] RED：两 writer 与干运行互斥/不写生产；成功后原子发布；损坏candidate可回滚。
- [ ] GREEN：实现适配器，测试中只 mock 外部 HTTP；正文解析、归一化、合并、写入使用真实代码。
- [ ] 经授权凭据可用时执行至少一次真实小量接入，交付脱敏证据；缺凭据如实停在M1并列明未接来源，不冒称已联通。
- [ ] 准备 Linux systemd timer/Windows 计划任务的**配置说明**，以 `--output <内容数据绝对路径>` 显式路径运行；启用调度需部署授权，不在本任务自动安装自启。

**Verify**：`node --test tests/ingestion/*.test.mjs`；`node scripts/ingest-content.mjs --dry-run --source <已配置id> --output <临时路径>`；正式接入另记录返回状态、快照日期、来源署名截图，不输出密钥。

**Deliverable**：M2 数据接入报告，或清楚的 M1/待接来源报告；提供配置清单不是接入成功证据。

## T10：全量验收、构建与独立审查

**Files**：更新 `scripts/test-redesign-ui.py`、README测试说明、设计系统中的导航/布局说明；新增 `docs/redesign/2026-10-22-ai-community-marketplace/acceptance-report.md`。

- [ ] 按 01 的 J01—J12 各提交实际结果、测试/手工步骤、截图或响应证据；缺源使用什么状态必须可见。
- [ ] `node --test tests/domain/*.test.mjs tests/storage/*.test.mjs tests/api/*.test.mjs tests/frontend/*.test.mjs tests/ingestion/*.test.mjs` 全部通过。
- [ ] `python3 scripts/test-redesign-ui.py` 和适配后的 `scripts/test-ui-regressions.py` 全部通过；已有三个 Node 回归脚本通过。
- [ ] 375/768/1024/1440 **真实内容视口**截图；验证浮卡片、底部导航、对比栏、搜索和输入无遮挡；自动对比登录tabs各状态至少4.5:1。
- [ ] 构建前 syntax 检查；`node scripts/build.mjs` 成功；确认所有 ES module/新增静态文件被复制；index 资产版本更新。
- [ ] 开发与生产模式各在隔离数据启动一次，接口与页面结果一致；不得用静态 preview 替代全栈生产验证。
- [ ] 检查代码未写死测试模型、排行或实时日期；源码/构建不含 API key、业务JSON或私有附件；来源底部真实对应当前数据。
- [ ] 独立代码审查检查 Review Focus 五项、DTO权限、迁移、旧功能回归。Critical/Important 必须修复并重跑相关及整体套件；小问题如未处理须列明。
- [ ] 提交最终文件清单、依赖变化、测试命令/退出码、数据差异、已启用/未接通来源、未覆盖范围和回滚方案。不能只报告“页面看起来正常”。

**Deliverable**：可复核验收包；准确说明 M1/M2 状态，不以“测试通过”掩盖没有真实来源。

## T11：交接、部署准备与回滚（不含自动部署授权）

- [ ] 整理上线候选：src、server、配置、锁文件、dist，以及版本说明；不把本机密钥打包。
- [ ] 提供业务数据备份位置和内容快照备份；迁移先在副本 dry-run，报告未知分类，不自动重写未知数据。
- [ ] 提供部署步骤：维护窗口/备份 → 发布文件 → 必要时受控业务服务重启 → 健康检查 → 公开/私有接口核查 → 有授权后启用采集调度 → 记录首轮采集结果。
- [ ] 说明 Node 服务重启会让当前内存登录会话失效；新后端接口需要重启，不能像之前仅改静态CSS那样认为构建即全部生效。
- [ ] 回滚步骤：停止新采集任务 → 恢复上一版代码与dist/内容快照 → 按验证过的逆迁移或备份恢复类别字段 → 保留期间新增用户消息订单，不用旧整库盲目覆盖 → 验证健康与历史数据。
- [ ] 未获得执行部署的明确授权时，将候选版本和上述步骤交给所有者，保持运行服务不变。

## 12. Agent 每项完成报告格式

```text
Task：Txx，完成/受阻/部分完成
批准文档：版本与 Axx 变更
改动：文件及目的（区分已有未提交修改）
RED 证据：测试名称、失败原因
GREEN 证据：实际命令、退出码、测试数量
接口/数据：变更与兼容结果
视觉：保留了什么，哪些必要布局变化
数据来源：live/manual/demo/stale/unavailable 及依据
未完成：缺少的凭据、未覆盖用例、已知问题
下一项：依赖已满足与否
```

## 13. 技术交接核对

- 现有 `server.mjs` 在 requireAuth 后处理大量接口，不能直接把整段移动到公开区域。
- 现有 `src/app.js` 的 render 会调用依赖 currentUser 的函数；游客入口必须拆生命周期，不能只关闭登录弹窗。
- 现有完整构建是 src→dist 复制，模块引入路径必须相对一致；server 文件不复制到 src。
- 现有发布 lane 非 quick 默认为 expert 的分支必须修改并测试 qa；旧匹配 `seller.lanes` 与UI旧标签不能遗漏。
- 现有订单与房间关联不等于任务唯一订单；新列表用 orderId，任务用 demandId，不能用“替换data属性名”却保留错误id。
- 当前运行环境的 Node 在 `/home/maxon/workspace/.runtime/node-v24.21.0-linux-x64/bin/node`，普通 PATH 不一定包含 node。执行时检测实际环境，不修改 HOME/CODEX_HOME 等系统变量。
- 当前仓库有此前未提交修复；代码实施者不可将 HEAD 到工作区的全部 diff 当作自己新写的代码。

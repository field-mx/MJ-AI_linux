# AI_Broker 综合门户更新 Implementation Plan · v2

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:executing-plans` to implement this plan task-by-task after user approval. Steps use checkbox syntax for tracking. 本稿为待审核计划；本轮只写文档，禁止执行以下实现、采集、迁移和发布动作。采用原生顺序执行；如需改变执行方式，先依据用户届时指示调整。

**Goal:** 将现有网站更新为面向普通中文用户、手机双列/桌面多卡片、能够真实完成“看懂AI用途 → 选择AI → 找人合作”的可上线门户；示例仅辅助理解。

**Architecture:** 沿用原生页面与Node HTTP服务，公开内容、私有业务、中文运营队列、持久会话和只读示例分别存储；现有路由负责装配。正式账号逐对象鉴权、业务写入幂等，中文内容审核后才能公开，示例不能进入真实任务/消息/订单。首版单业务写进程，负载与恢复验收未通过则阻止发布。

**Tech Stack:** 原生 HTML/CSS/JavaScript ES modules、Node.js 内建 HTTP/文件 API、现有 SVG 图表、Node test runner、现有 Python/Firefox 浏览器测试。无默认新增生产依赖。

**Spec:** [产品与交互规格](../../redesign/2026-10-22-portal-experience/02-产品与交互规格.md)；另读[审核决定](../../redesign/2026-10-22-portal-experience/00-审核入口.md)、[调研](../../redesign/2026-10-22-portal-experience/01-调研报告.md)、[验收矩阵](../../redesign/2026-10-22-portal-experience/03-验收矩阵.md)。

**Production Spec:** [生产可用与示例隔离规范](../../redesign/2026-10-22-portal-experience/04-生产可用与示例隔离规范.md)，与产品规格具有相同约束力。D1—D5已确定；只有本轮执行授权尚未给出，不得再次把D4标可选或将手机改回单列。

## Global Constraints

- 保留原生 ES modules、Node HTTP 服务和现有 JSON 存储边界；本期不迁移框架。
- 资讯、榜单、选型可由游客访问；发布、私聊、订单、个人资料沿用现有鉴权。
- 本期不做用户发帖评论、自动播放短视频、付费模型调用、真实支付和 APP 开发。
- 保留 2—4 模型对比上限；榜单不同来源不混算统一总分。
- 自动榜单同步仍按服务端 300 秒检查、页面 60 秒检查 revision；AA 仍标人工快照。
- 普通文本对比度至少 4.5:1；移动端正文和输入框至少 16px；主要触控目标至少 44×44px。
- 图片、Logo、模型身份、价格、指标、案例均有出处；缺失值显示未知，不编造。
- 新页面兼容 375、768、1024、1440px；页面本身不横向溢出，宽表只在自身容器滚动。
- 私有账号、邮件、消息、简历和附件不因新公开页面被泄露；任何旧数据不得为演示而清空。
- 所有上线报道默认中文，逐条具备通俗能力小标题、图片和对应 AI Logo；未经中文校验的源条目不直接公开。
- 首页资讯手机双列，桌面按宽度展示3—4列卡片；资讯详情和长文保持单列阅读。
- 服务者、案例、真实任务与消息是必做；示例有独立数据域，不创建可登录的公共示例账号。
- 所有已开放业务走真实后端并持久保存；未接入的支付、托管或下载能力不得以模拟成功按钮上线。

## Review Focus

1. 多机构/同名/多推理档/更换提供商：不能把别的型号的价格或成绩拼给当前模型（T5）。
2. 英文/混合语言来源、原文变更、能力句缺失：只能发布对应版本的已审中文，375px双列仍可读（T2a、T3）。
3. 快速切换、断网重试、服务重启：不丢输入，不重复发单/消息/订单，已确认写入可恢复（T0a、T6、T8、T8a、T9）。
4. demo管理员、示例引用、真实用户越权：示例无生产权限或写入能力，他人私信/附件/简历不可读（T0a、T7、T7a、T8）。
5. 缺失/零值/异常值/旧批次：表图保持口径；示例成交/模拟资金不能冒充真实合作（T5、T6、T8a）。

---

## 0. 执行前必读与约定

工作目录：`/home/maxon/workspace/AI_Broker`。当前读取版本 `0.10.1`，现有业务与公开榜单已运行。此版本号只描述调研基线，执行时重新确认实际版本。

**v2顺序：T0 → T0a → T0b → T1 → T2 → T2a → T3 → T4 → T5 → T6 → T7 → T7a → T8 → T8a → T9 → T10。** 保留原任务编号以便对照；新增字母任务是独立交付单元。安全和备份基础先于新增后台；中文发布先于首页验收；真实合作状态先于上线。不得用“有demo”跳过真实业务测试。

当前工作树有大量未提交改动；不得 reset、clean、覆盖或将所有文件一并提交。先记录批准后执行起点，再逐任务形成 scoped diff。提交只在届时用户授权范围内进行；没有提交授权则保留可审查变更，不用提交作为任务完成前提。

下文“新增”文件在本轮均尚不存在。所有未来命令在项目根目录执行。Node 不在 PATH 时使用现有 `/home/maxon/workspace/.runtime/node-v24.21.0-linux-x64/bin/node`。沙箱禁止子进程测试隔离时，纯单元可使用 `--test-isolation=none`；需要 HTTP 监听/浏览器的检查使用环境允许的执行方式，不把权限错误当测试失败或成功。

原则：领域/数据/权限变化先增加有意义的失败用例，再实现再验证；低影响纯视觉尺寸改动直接以截图、键盘和对比度验证，避免写只检查 CSS 字符串的测试。所有业务测试用独立临时 fixture，不操作生产 `data/store.json`。

## 1. 文件与职责分配

| 子系统 | 修改现有文件 | 新增文件及职责 |
|---|---|---|
| 基础界面 | `src/styles.css`、`src/index.html`、`src/modules/shared-ui.js`、`src/modules/redesign.js` | `src/styles/portal.css` 设计 token/新页面；`src/modules/portal-interactions.js` 浮层/焦点/过渡 |
| 资讯数据 | `server/content/normalize.mjs`、`server/content/ingestion.mjs`、`server/storage/content-store.mjs`、`config/content-sources.json`、`scripts/ingest-content.mjs`、`deploy/ai-broker-content.service`、`deploy/ai-broker-content.timer` | `server/content/news-presentation.mjs` 新闻展示 DTO；`config/portal-editorial.json` 核验编辑资料；`src/assets/portal/` 已批准静态媒体；`deploy/ai-broker-news.service`/`.timer` 新闻周期 |
| 资讯页面 | `src/pages/info.js` | `src/modules/news-card.js` 资讯卡与实体徽标 |
| 场景路径 | `src/modules/router.js`、`src/modules/task-drafts.js`、`server/domain/model-selection.mjs` | `src/pages/guide.js` 三步引导；`src/modules/journey-context.js` 背景规范化及合并 |
| 对比数据/UI | `server/routes/redesign.mjs`、`src/pages/models.js` | `server/domain/model-comparison.mjs` 证据矩阵；`src/pages/compare.js` 对比页面；`src/modules/comparison-table.js` 表格渲染与字段过滤 |
| 榜单体验 | `src/pages/rankings.js`、`src/modules/ranking-charts.js`、`server/domain/ranking-dashboard.mjs` | `src/modules/ranking-table.js` 原始表；`src/modules/ranking-controls.js` 榜单局部交互 |
| 真实服务者（必做） | `server/routes/redesign.mjs`、`server.mjs`、`src/pages/market.js`、`src/app.js` 个人中心公开编辑入口 | `server/domain/provider-public.mjs` 公开投影与权限；`server/domain/task-room.mjs` 复用任务会话创建；`src/pages/providers.js` 目录/详情/案例 |
| 发布衔接 | `src/pages/publish.js`、`src/modules/redesign.js`、`server/routes/redesign.mjs` | `server/domain/journey-context.mjs` 服务端校验与公共来源投影 |
| 验证 | 现有 `tests/{domain,frontend,content,api}/`、`scripts/test-redesign-ui.py`、`scripts/test-rankings-ui.py` | 下列每任务精确列出的测试文件；`scripts/test-portal-ui.py` 端到端；`scripts/measure-portal.py` 性能与视觉证据采集 |
| 正式账号与安全 | `server.mjs`、`src/app.js`、`src/modules/api-client.js`、`server/storage/business-store.mjs`、`tests/helpers/test-server.mjs` | `server/security/production-policy.mjs`、`session-store.mjs`、`request-guard.mjs`；`scripts/manage-admin.mjs` 正式运营者私有授权 |
| 中文运营 | `server/content/ingestion.mjs`、`server/routes/redesign.mjs`、`server.mjs`、`src/modules/redesign.js` | `server/content/news-localization.mjs`、`translation-provider.mjs`、`server/storage/editorial-store.mjs`、`server/routes/editorial.mjs`、`src/pages/editorial.js` |
| 隔离示例 | `src/pages/providers.js`、`src/app.js`、`src/modules/router.js`、`server/routes/redesign.mjs` | `config/portal-examples.json`、`server/domain/portal-examples.mjs`、`src/pages/examples.js`、`src/modules/chat-message-view.js` |
| 真实合作与可靠消息 | `server.mjs`、`src/app.js`、`src/modules/redesign.js` | `server/domain/collaboration-order.mjs`、`message-delivery.mjs`、`src/modules/message-delivery.js` |
| 运维与恢复 | `server.mjs`、相关部署/README说明 | `server/operations/readiness.mjs`、`state-snapshot.mjs`、`scripts/backup-state.mjs`、`restore-state.mjs`、`deploy/ai-broker-backup.service`/`.timer` |

`src/modules/redesign.js` 只做路由、鉴权衔接和动作分发；新的表格、筛选与媒体逻辑不继续全部堆入该文件。`src/pages/models.js` 移出 renderCompare 后，其导入方改从 compare.js 获取，同一页面只注册一个 renderer。

## T0：确认批准稿与可回退基线（P0）

**Files:** 新建 `docs/redesign/2026-10-22-portal-experience/execution-log.md` 和 `content-register.md`；只读检查 package、现有部署记录及相关源文件。

**Interfaces:** 消费用户已确定的D1—D5；产出范围、旧文件哈希、业务集合计数、接口契约、素材使用记录及生产依赖台账。哈希/计数不包含密码等原文。

- [ ] 冻结v2范围：服务者/案例/示例/真实消息必做；记录中文版要求、2/3/4列断点与后台审核条件。不得跳过D4。
- [ ] 记录现有未提交变更，保存可恢复应用快照；生产业务数据只在受控私有位置备份，不写入公开文档或静态目录。
- [ ] 在独立 fixture 上运行现有回归并记录真实结果；先前 36 Node、27 浏览器通过只作为历史记录，不能代替当前基线。
- [ ] 按验收矩阵记录首页/榜单/对比的截图及性能基线、设备、浏览器和数据集。
- [ ] 整理12条已核验中文报道及能力小标题、6张报道图片、8个涉及实体；另准备3服务者/3案例/2段对话示例，单独台账。不足项补齐后验收，不造数据。
- [ ] 记录正式域名/TLS、真实邮件、正式运营账号、备份位置、翻译是否配置等依赖，只记录状态和环境变量名，不抄密钥。没有翻译密钥采用完整人工后台；TLS/真实邮件未验证则不能宣称生产可用。

**Review gate:** 交付范围和素材可用性与批准稿一致，后续无需再次询问已批准的常规实现选择。

## T0a：正式账号、持久会话与请求防护（P0）

**Files:** 修改 `server.mjs`、`src/app.js`、`src/modules/api-client.js`、`server/storage/business-store.mjs`、`tests/helpers/test-server.mjs`；新增 `server/security/production-policy.mjs`、`server/security/session-store.mjs`、`server/security/request-guard.mjs`、`scripts/manage-admin.mjs`、`tests/domain/production-policy.test.mjs`、`tests/api/production-security.test.mjs`。

**Interfaces:**
- `resolveProductionPolicy({argv:string[],env:Object}):Object`：strict production由--production或APP_MODE确定，冲突拒绝；生产demo永远不能启用。
- `requireRealOperator(req,store):User`：正式鉴权+运营授权+非demo；权限不得由客户端字段决定。
- `createSessionStore({path,clock}):{create,get,revoke,revokeUser}`：create(userId)返回原始token，get(token)返回有效session或null；文件仅保存token摘要，7天绝对/24小时空闲过期、权限600、原子写。
- `guardMutation(req,{session,allowedOrigin,csrfToken}):void`：同源+绑定匿名设备/正式会话的CSRF校验，失败403；`checkRateLimit(key,policy,now)`失败429含Retry-After。
- `manage-admin.mjs --user-id <formal-user> --grant/--revoke`：仅服务器私有CLI，拒绝demo及不存在/未验证账号；不提供公开提权接口。

- [ ] 写失败用例：生产默认demo登录失败、已有demo cookie被拒、demo不能进后台；正规账号重启后会话有效，过期/吊销失效；会话文件无原token；持久化失败不返回登录成功。
- [ ] 运行 `node --test tests/domain/production-policy.test.mjs tests/api/production-security.test.mjs`，确认新行为失败。
- [ ] 实现生产启动策略，不删除旧业务历史；去掉生产示例快捷登录/明文凭据；测试helper明确隔离测试模式和数据目录，另提供strict production fixture，不能让生产安全用例借demo登录通过。
- [ ] 替换内存sessions为私有持久仓储；增加GET `/api/auth/csrf`及前端token携带；登录后轮换，写入API逐次检查Origin/CSRF；实现04规格限流初始值，不影响正常表单/附件重试。
- [ ] 收窄bootstrap身份DTO：本人邮箱保留，其他人只返回必要业务称呼/参与者，公共目录不枚举邮箱；正式注册成功记录服务端emailVerifiedAt，未验证旧账号不能直接授予operator；实现真实operator守卫与私有CLI。
- [ ] 增加跨源/缺token403、普通账号后台403、他人资料/消息/附件不可访问、限流429与恢复、TLS代理头伪造、邮箱未验证不能注册等用例；新增纯文本/外链协议验证。
- [ ] 完善业务/会话写入的同目录原子替换与失败处理；不引入多个业务写进程。运行本任务测试及受影响账号/API回归，旧浏览器缺token时提示刷新且保留输入，不假报成功。
- [ ] 在独立候选环境验证本任务形成可启动的最小安全基线并归档，作为T10安全回滚候选；此步骤不绕过用户的最终生产发布授权。

**Deliverable:** 新后台可依赖真实权限；正式用户可持久登录，示例账号没有生产访问权；TLS/邮件等尚未具备的依赖明确保留发布阻断状态。

## T0b：健康状态、一致备份与恢复工具（P0）

**Files:** 新增 `server/operations/readiness.mjs`、`server/operations/state-snapshot.mjs`、`scripts/backup-state.mjs`、`scripts/restore-state.mjs`、`deploy/ai-broker-backup.service`、`deploy/ai-broker-backup.timer`、`tests/domain/state-snapshot.test.mjs`、`tests/api/readiness.test.mjs`；修改 `server.mjs` 与运维说明。

**Interfaces:**
- `readReadiness({paths,lastSourceStates,diskThresholdBytes}):{ready:boolean,checks:Object}`：检查业务库/磁盘/worker状态，公开GET `/api/ready`只返回ready及通用状态；详细GET `/api/admin/operations`用T0a运营守卫。
- `createStateSnapshot({paths,outputDir,clock}):SnapshotManifest`：由唯一Web写进程协调短写暂停并取得一致快照/附件引用，记录文件白名单、摘要、大小、时间；不把CLI直接复制活动JSON当一致备份。
- `restoreStateSnapshot({snapshotDir,targetDir,expectedManifest,maintenance}):Object`：校验哈希/白名单/路径、不恢复到活动生产路径；生产恢复必须先停写并按T10授权，恢复后吊销旧会话。
- `backup-state.mjs --socket <private-operations.sock>`：仅通过权限0600的本机Unix socket请求唯一Web进程创建快照；socket只支持健康/备份，不接收任意文件路径/角色修改，不使用浏览器管理员token。备份目的地由服务私有配置固定。
- 每日backup timer仅向私有固定目录生成备份、保留7个每日版本；备份文件权限600，不提供公开下载URL；异机备份目的地配置单独记录，不伪称本机备份已跨机。

- [ ] 写失败用例：坏业务JSON/磁盘不足ready失败；内容源失败能显示stale且不伪装业务健康；公开健康无路径；普通账号看详细运维403。
- [ ] 写备份/恢复失败用例：摘要错误、缺必需文件、路径穿越/符号链接拒绝；业务+会话+运营队列+公开内容+引用附件恢复一致；新增未确认临时文件不混成正式附件。
- [ ] 运行 `node --test tests/domain/state-snapshot.test.mjs tests/api/readiness.test.mjs`确认新行为失败；实现健康、脱敏失败状态、一致快照与私有工具，后台可见操作结果。
- [ ] 后续尚不存在的队列/案例集合按可选集合兼容；记录恢复点和新增数据风险，正常重启保留会话、灾备恢复使旧会话失效。低磁盘时拒绝新上传/写入而非假成功。
- [ ] 在独立目录实际恢复并比较业务对象/附件摘要，运行新增测试；准备timer但到T10部署才启用。错误日志含requestId/事件码，不含私信/凭据。

**Deliverable:** 运维/恢复有真实实现，后续T9可以实际故障演练，不是只写一份“建议备份”的清单。

## T1：设计规范、导航和交互基础（P1）

**Files:** 修改 `src/index.html`、`src/styles.css`、`src/modules/shared-ui.js`、`src/modules/router.js`、`src/modules/redesign.js`；新增 `src/styles/portal.css`、`src/modules/portal-interactions.js`、`tests/frontend/portal-navigation.test.mjs`。

**Interfaces:**
- `runContentTransition(update:()=>void,{reducedMotion:boolean}):Promise<void>`，更新只执行一次，不支持 View Transition 时同步更新。
- `openPortalDialog({trigger:HTMLElement,title:string,content:HTMLElement}):{close:()=>void}`，负责初始焦点、Esc、焦点恢复。
- router接受guide/expert/case/examples/editorial与原有路由；examples公开只读，editorial服务端正式运营权限；旧URL含义保留。

- [ ] 为“未知路由回 info、旧 market mode 保留、新公开路由、过渡失败仍更新一次”写失败用例；无浮层时不锁定键盘。
- [ ] 运行 `node --test tests/frontend/portal-navigation.test.mjs`，确认因新行为缺失失败。
- [ ] 按D1固定配色实现token；显式覆盖旧紫色主题相关状态，不抹除品牌Logo；简易模式的术语旁提供中文解释，错误/加载/验证信息为中文。
- [ ] 实现三项主导航、搜索、右上角业务入口、手机快捷操作；暂未完成的页面入口仅在其任务完成后启用。
- [ ] 实现函数与 reduced-motion 回退；本地状态操作立即反馈；不引入转场等待网络的全站遮罩。
- [ ] 运行该测试并检查首页、登录/注册、消息页的四视口截图、文字对比度与弹窗键盘路径。

**Deliverable:** 可复用的极简界面基础，无尚未实现却可点击的空壳入口。

## T2：资讯图片、AI 实体和来源展示数据（P2）

**Files:** 修改 `server/storage/content-store.mjs`、`server/content/normalize.mjs`、`server/content/ingestion.mjs`、`server/routes/redesign.mjs`、`scripts/ingest-content.mjs`、`deploy/ai-broker-content.service`、`deploy/ai-broker-content.timer`；新增 `server/content/news-presentation.mjs`、`config/portal-editorial.json`、`src/assets/portal/`、`deploy/ai-broker-news.service`、`deploy/ai-broker-news.timer`、`tests/content/news-presentation.test.mjs`、`tests/content/source-selection.test.mjs`。

**Interfaces:**
- `resolveNewsPresentation(news:Object,content:Object):Object` 返回旧新闻字段及 `cover:{src,width,height,alt,credit,kind}|null`、`entities:{id,name,logoUrl,kind}[]`，只允许批准的静态媒体路径。
- `mergeEditorialContent(content:Object,editorial:Object):Object`仅合并初始媒体/实体映射，不覆盖日期/已审核中文或源权限；中文种子导入私有队列为draft，实际发布由T2a审核路径完成。
- `selectIngestionSources(sources:Object[],{kind:string|null,sourceId:string|null,rankingsOnly:boolean}):Object[]` 在 ingestion.mjs 导出，由 CLI 调用；新增 `--kind news|catalog|ranking`，不合法或冲突参数明确报错，`--rankings` 旧参数保持兼容。
- 内容库新增集合和新闻字段严格采用规格 8.1；旧库无字段时回退为空集合、report/release_index 准确分类。

- [ ] 写用例：旧快照可读；不存在/不合法 asset 不输出危险 src；未知实体；多个实体；媒体 Logo 与 AI Logo 区分；来源更新不丢人工核验图片；标题/alt 恶意文本不变 HTML。
- [ ] 运行 `node --test tests/content/news-presentation.test.mjs` 验证缺新接口或断言失败。
- [ ] 落地手工批准的本地素材与编辑覆盖数据；仅使用有依据的图文。RSS 提取仅限当前允许来源提供的字段；无素材的远程源不启用任意 URL 下载。
- [ ] 扩展资讯 list/detail 公共 DTO；补 entityId 过滤所需实体/型号映射，保留旧字段和分页。
- [ ] 将媒体/实体合并接到采集发布前；兼容锁/revision/原子写入，`--rankings`不清空编辑集合；配置种子不得绕过T2a审核覆盖正式中文。为新增字段变更保留可控迁移能力，旧不安全登录策略不能作为回滚目标。
- [ ] 为kind过滤、不合法参数、仅榜单不清空媒体、revision冲突不覆盖写入增加测试；先确认新增断言失败，再实现选择函数。新闻service使用`--kind news`，timer每15分钟；原content service改为`--kind catalog`，保留每日周期；原榜单300秒任务不重复抓取。
- [ ] 运行新增测试与 `node --test tests/content/*.test.mjs tests/api/redesign.test.mjs`；确认公开新闻不需要读取私有业务库。新timer配置到发布阶段才安装启用；执行前的dry-run只针对独立输出路径，不触碰生产缓存。

**Deliverable:** 真实内容可展示封面与 AI Logo，数据字段经过验证；素材台账可审查。

## T2a：中文翻译、通俗能力句与真实运营发布（P2）

**Files:** 新增 `server/content/news-localization.mjs`、`server/content/translation-provider.mjs`、`server/storage/editorial-store.mjs`、`server/routes/editorial.mjs`、`src/pages/editorial.js`、`tests/content/news-localization.test.mjs`、`tests/api/editorial.test.mjs`；修改 `server/content/ingestion.mjs`、`server/content/news-presentation.mjs`、`server/storage/content-store.mjs`、`server/routes/redesign.mjs`、`server.mjs`、`src/modules/redesign.js`。

**Interfaces:**
- `fingerprintNews(news:Object):string`：来源ID/URL/实际内容摘要计算，不含检查时间。
- `ingestNewsCandidates(candidates:Object[],{editorialStore,now}):Object`：按新闻ID/指纹入私有pending，不直接发布batch.news；`runIngestion`增加editorialPath参数，CLI新闻模式显式`--editorial-output`，dry-run两库都不写。
- `validateLocalizedDraft(input:Object):{valid:boolean,fieldErrors:Object}`：04规格字段长度/中文/能力句/证据引用；只表示结构合格，不能代替事实审校。
- `createEditorialStore(path):{read,mutate}`：私有队列revision+原子写；`transitionLocalization(record,{action,actor,expectedRevision},now):NewsLocalization`执行04状态机。
- `publishLocalization({localizationId,expectedRevision,editorialStore,contentPath}):{published:boolean,contentRevision:number,localizationRevision:number}`：只发approvedRevision对应版本，公共快照锁/版本检查、幂等及中断对账，published元数据不改变已批准内容身份。
- `translateNews(input,{signal,provider}):Promise<LocalizedDraft>`：无provider时报配置缺失，不返回伪译文；20秒超时、有界重试/预算/指纹去重，生成draft而非已发布。
- `renderEditorial(route,c):Promise<string>`调用04规格admin API，消费T0a正式operator守卫。

- [ ] 写失败用例：纯英文标题不能发布；国内外源都需中文能力句；保留型号名但不允许空中文；伪能力/无证据进入待审；新指纹不覆盖已批中文；withdrawn不被采集复活。
- [ ] 运行 `node --test tests/content/news-localization.test.mjs tests/api/editorial.test.mjs`，确认因接口/状态缺失失败。
- [ ] 实现真实队列与中文编辑页：待处理→draft→review→approved→publish，支持下架、字段报错、版本冲突保留输入；隐藏页面入口不作为权限校验，普通账号与demo调用接口均403。
- [ ] 实现人工中文路径为默认可用方案；自动provider仅在密钥/预算/来源处理依据全部满足时启用。测试模拟上游只验证适配器，真实生产不得fallback到测试stub或英文。
- [ ] 将采集batch.news从直接合入公共news改为私有入队；新闻service传显式editorial-output，榜单/目录不读私有队列。list/detail仅用已批准中文；旧英文入队保留原ID，12条核验完成后才切换。为dry-run不写两库、榜单不依赖私有队列新增测试。
- [ ] 增加发布写锁冲突、公共快照写成功但队列回写失败的幂等恢复、下架后源轮询、翻译429/超时/超预算和恶意原文指令用例；全部测试通过。
- [ ] 使用正式运营权限fixture从后台新增第13条中文报道，再以游客GET和刷新验证真实公开；非运营者不能读取队列，日志不含密钥/私有审核信息。

**Deliverable:** 不是一次性中文静态页面，而是可持续处理国内外资讯的真实中文运营系统；自动翻译未配置时功能边界如实显示。

## T3：首页、资讯详情与场景内容布局（P2）

**Files:** 修改 `src/pages/info.js`、`src/modules/redesign.js`、`src/styles/portal.css`；新增 `src/modules/news-card.js`、`tests/frontend/news-card.test.mjs`；浏览器覆盖加入 `scripts/test-portal-ui.py`。

**Interfaces:** `renderNewsCard(news:Object,{variant:'featured'|'feed',entityRoute:(id:string)=>Object}):string`；消费T2/T2a已审中文DTO，必须有capabilityHeadline、中文标题和AI实体；生成语义article/链接，无嵌套点击，复用转义与routeUrl。

- [ ] 先为中文能力句/中文标题、缺图/缺Logo、三实体及+N、长中英型号/恶意摘要写用例；禁止外文稿回退公开；详情和卡片指向同一稳定ID。
- [ ] 运行 `node --test tests/frontend/news-card.test.mjs` 确认新增行为缺失。
- [ ] 实现规格第4节：1＋2重点区、12条分页卡片；375—767px双列（边距12/间距10）、768—1199px三列（间距16）、≥1200px四列（间距20）；取消固定阅读侧栏，以横向场景/榜单模块衔接。手机主卡可跨列，普通报道双列，不用伪点赞或自动轮播。
- [ ] 详情展示图注、原始来源、编辑解读与相关模型；保留收藏和已有发布入口。Logo 点击进入 models entityId 筛选，未匹配型号只显示解释。
- [ ] 实现图片 onerror 单次回退和预留尺寸；返回恢复筛选、页码和滚动，标题超长不撑宽。
- [ ] 在375/390/430px断言两张普通卡同排，768/1024px三列、1440px四列；200%文字放大可重排，但正常375px不得回单列。完整查看能力句/标题/Logo的布局，无重叠或水平溢出。
- [ ] 运行单元和 `python3 scripts/test-portal-ui.py` 新闻流程，核验首屏图文、中文含义与图片出处；详情仍单列长文，运营页发布的新报道自动进入真实首页。

**Deliverable:** 首页和详情有真实图文且可继续探索，不只是换配色。

## T4：场景引导与探索背景（P3）

**Files:** 新增 `src/pages/guide.js`、`src/modules/journey-context.js`、`tests/frontend/journey-context.test.mjs`；修改 `src/modules/router.js`、`src/modules/redesign.js`、`src/pages/info.js`、`src/pages/models.js`、`server/domain/model-selection.mjs`。

**Interfaces:**
- `normalizeJourneyContext(input:Object):JourneyContextV2`（规格 8.3）。
- `mergeJourneyContext(existing:JourneyContextV2,incoming:Partial<JourneyContextV2>):JourneyContextV2`：去重追加引用，数组截到限制；空输入不覆盖已填目标，明确用户编辑才能替换目标；来源 ID 不从自由文本猜测。
- `renderGuide(route:Object,c:Object):Promise<string>`；其事件由 redesign 分发，步骤状态存在当前草稿而非全局共享 URL。

- [ ] 先写“文章＋模型引用同时保留、超过 4 模型不扩容、空目标不覆盖、返回上一步保留、entityId 精确过滤”的用例。
- [ ] 运行 `node --test tests/frontend/journey-context.test.mjs tests/domain/redesign.test.mjs`，确认新增场景断言失败。
- [ ] 实现三步规则引导与可跳过预算；使用已存在行业/应用 ID 和模型证据，给符合/未知/不符合原因；不引入收费 AI 调用。
- [ ] 选型列表支持简易入口、展开高级约束；既有 capability/access/pricingMode 筛选保持兼容。
- [ ] 验证游客可完成引导与模型候选筛选；零候选有恢复方式；上述测试通过。

**Deliverable:** 小白能从问题进入可解释的候选列表，并有结构化背景供发布复用。

## T5：可核验模型对比矩阵（P3）

**Files:** 新增 `server/domain/model-comparison.mjs`、`src/pages/compare.js`、`src/modules/comparison-table.js`、`tests/domain/model-comparison.test.mjs`、`tests/frontend/comparison-table.test.mjs`、`tests/api/model-comparison.test.mjs`；修改 `server/routes/redesign.mjs`、`src/pages/models.js`、`src/modules/redesign.js`。

**Interfaces:**
- `buildComparisonMatrix(content:Object,modelIds:string[]):ComparisonMatrix`（规格 8.2），只按精确 ID 与已核验 binding 取值；区分未知配置，不做模糊名称匹配。
- `filterComparisonRows(matrix:ComparisonMatrix,{preset:'basic'|'developer',differencesOnly:boolean,availableOnly:boolean}):ComparisonMatrix`，不变更原数据。
- `renderComparisonTable(matrix:ComparisonMatrix):string`；`renderCompare(route,c)` 移至 compare.js。
- 若成本估算器批准：`estimateApiCost({inputTokens,outputTokens,inputPerMillion,outputPerMillion,currency}):{amount:number,currency:string}|null`。

- [ ] 写领域失败用例：同名不同 reasoning/provider 不串值；ECI/百分数分组；零值保留；缺失/NaN/Infinity 非有效值；全未知不算差异；API/月费分行；失效 ID 列入 invalidIds。
- [ ] 如批准估算器，写输入100万、输出200万、单价2/8得18同币种单位；未知价格/负用量返回 null，不能零元。
- [ ] 运行 `node --test tests/domain/model-comparison.test.mjs`，确认行为缺失失败。
- [ ] 按规格实现矩阵及 API 兼容扩展 `matrix`；价格和能力只绑定同一已核验型号配置，没有的数据留下原因。不要为达到行数而造字段值。
- [ ] 实现基础/开发者预设、按组折叠、差异/有数据项过滤、固定表头列、2—4模型、复制链接；CSV 复用或集中现有安全导出逻辑，避免公式注入。
- [ ] 写 API/前端测试验证 DTO 结构、XSS、导出单位/来源/日期、链接不含私有背景；运行上述三个新测试文件。
- [ ] 浏览器验证手机读到第 4 模型、移除后少于 2 个的恢复界面、回退与刷新重建对比。

**Deliverable:** 能实际查明各项数据与缺失原因的详细矩阵，并保留原 compare API 的 items 等字段。

## T6：榜单表图交互与同步体验（P3）

**Files:** 修改 `src/pages/rankings.js`、`src/modules/ranking-charts.js`、`src/modules/redesign.js`、`server/domain/ranking-dashboard.mjs`；新增 `src/modules/ranking-table.js`、`src/modules/ranking-controls.js`、`tests/frontend/ranking-table.test.mjs`；扩展 `tests/frontend/ranking-charts.test.mjs`、`scripts/test-rankings-ui.py`。

**Interfaces:**
- `renderRankingTable(snapshot:Object,{selectedIds:string[],columns:string[],sort:string}):string`，精确值与图表共用 visibleSnapshot。
- `mountRankingControls(root:HTMLElement,{onRouteChange:Function,onCompare:Function}):()=>void` 返回清理函数，导航时卸载监听器和 timer。
- `collectComparablePoints(snapshot:Object):{points:Object[],excludedCount:number,group:string}`；同配置、有限值、同单位才进入散点与前沿。
- `applyRankingRevision(revision:number,{force:boolean}):Promise<void>` 接现有请求取消机制；有用户交互时先提示新版本，确认后才应用。

- [ ] 先扩展失败用例：来源0—4选择，默认展开非过期自动来源中priority最小且有当前数据者、手工URL优先；同分并列与原始精度；共同维度不足；未知成本排除计数；ECI区间不转百分数、不算分数/美元；零成本不产生无穷比值；非法值不绘制。
- [ ] 运行 `node --test tests/frontend/ranking-table.test.mjs tests/frontend/ranking-charts.test.mjs tests/domain/ranking-dashboard.test.mjs` 记录新增断言失败。
- [ ] 实现紧凑来源条、默认一个展开面板、手机高级筛选抽屉；保留现有 source/sources、metric.*、scenario 等 URL。
- [ ] 实现固定表头列、图表/表格高亮联动、可键盘或触摸读值、区间和同组前沿；没有条件时给表格与原因。现有雷达不跨源拼图；ECI等不支持比值的来源在旧sort=value入口展示原因和切换按钮，不计算比值。
- [ ] 保留300/60秒更新策略、304/失败缓存和手动AA状态；使用中 revision变更只提示，用户应用后保留筛选/选中/折叠/位置/焦点。未交互且未聚焦时可局部更新。
- [ ] 扩展浏览器用例：输入中收到更新、选择模型后刷新、切图保留选择、快速切筛选最新请求生效、点第5模型被拒；运行新增单元和 `python3 scripts/test-rankings-ui.py`。

**Deliverable:** 主数据进入首屏，表图一致，来源与口径可核验，更新不抢走正在进行的操作。

## T7：真实自愿公开服务者与案例（P4，必做）

**Files:** 新增 `server/domain/provider-public.mjs`、`server/domain/task-room.mjs`、`src/pages/providers.js`、`tests/domain/provider-public.test.mjs`、`tests/api/provider-public.test.mjs`；修改 `server/routes/redesign.mjs`、`server.mjs`、`src/pages/market.js`、`src/app.js`、`src/modules/redesign.js`。

**Interfaces:**
- `toPublicProvider(profile:Object,store:Object):Object|null`、`toPublicCase(caseRecord:Object,store:Object):Object|null`，返回规格 8.4 allowlist，未公开返回 null。
- `saveProviderProfile(store:Object,userId:string,input:Object,now:string):Object`，本人资料校验；展示快照与私有 portfolio 独立；公开内容长度限制：称呼1—40、标题0—80、简介0—1000、标签各最多12且每项≤30字。
- `createTaskRoom(store:Object,{buyerId:string,sellerId:string,demandId:string,chatMode:'standard'|'e2ee'},now:string):Object`，同步 mutation 中运行，保留原任务所有权、招募状态、会话去重逻辑。
- `savePublicCase(store,{operatorId,id,expectedRevision,patch},now):Object`：白名单字段、授权依据与来源验证；发布/撤回走04规格admin/public-cases接口，不在公共端授予运营权限。
- `renderProviders/renderProvider/renderCase(route,c):Promise<string>` 分别消费公开接口；market hire 页装配目录。

- [ ] 写失败用例：旧库无新增集合；旧私有作品/简历默认不可见；他人PUT403；公开DTO不含email/ownerId/resume/存储路径/授权备注；撤回即时不可查；没有案例也能诚实显示。
- [ ] 运行 `node --test tests/domain/provider-public.test.mjs tests/api/provider-public.test.mjs` 确认失败。
- [ ] 实现空集合兼容及接口；修改 redesign 中 needsBusiness 的判断，将 providers/cases 纳入按需读取；资讯/榜单不依赖私有库。
- [ ] 将原 `POST /api/rooms` 的任务会话创建逻辑提取到 createTaskRoom；旧接口行为不变。新增 provider-invitations 在最新 business mutation 中解析档案并验证仍公开、任务招募中及本人所有、不自邀，再调用同函数；不通过服务器自发HTTP请求调用旧接口。
- [ ] 实现目录、详情、案例、本人显式公开/撤回入口；普通账号注册后可提交本人公开档案，刷新重登仍保留；不能用静态demo冒充此保存功能。目录无真人时保持真实空状态，由T7a提供独立示例。
- [ ] 实现正式operator的案例录入/修订/发布接口（04规格），在editorial页提供案例表单；绑定真实公开档案、授权依据与材料，published默认false；未经公开同意不发布。素材从批准目录选取，本期没有媒体上传能力就不展示假上传按钮。
- [ ] 不自动创建真人档案、不制造专业认证/评价/响应时间；素材只用批准静态资产ID，公开不能访问私有简历文件；新增档案/API沿用T0a CSRF与限流。
- [ ] 运行新测试及现有会话/订单 API 回归；验证撤回与邀请并发时以 mutation 中最新状态为准，重复邀请不重复建房。

**Deliverable:** 有真实对象的“找谁”路径，资料与联系动作可控；无人公开时有可用发布需求入口。

## T7a：示例服务者、案例与只读消息（P4）

**Files:** 新增 `config/portal-examples.json`、`server/domain/portal-examples.mjs`、`src/pages/examples.js`、`src/modules/chat-message-view.js`、`tests/domain/portal-examples.test.mjs`、`tests/api/example-isolation.test.mjs`；修改 `src/pages/providers.js`、`src/app.js`、`src/modules/router.js`、`src/modules/redesign.js`、`server/routes/redesign.mjs`。

**Interfaces:**
- `validateExamples(config:Object):{providers:Object[],cases:Object[],conversations:Object[]}`：根dataMode=example，3/3/2条，所有ID为example_、每会话6—10条中文消息，无真实账号/存储/凭据字段。
- `rejectExampleReferences(input:Object):void`：仅检查明确的引用ID字段（不搜索用户自由文字），真实发布/邀请/消息/订单的example_引用400且无写入；前缀检查之后仍需逐对象鉴权。
- `renderExamples(route,c):Promise<string>`调用公开只读examples接口；`renderChatMessage(message,{readOnly:boolean,dataMode:'live'|'example'}):string`共用气泡和附件说明，示例禁止发出业务请求。

- [ ] 写失败用例：样例记录结构/数量/标记、恶意HTML、真实邮件/凭据字段拒绝；示例ID作为真实引用被拒；样例不进入真实bootstrap/未读/订单/成交统计。
- [ ] 运行 `node --test tests/domain/portal-examples.test.mjs tests/api/example-isolation.test.mjs` 先看到新增断言失败。
- [ ] 从旧版明确属于demo的文案中人工整理3个服务者、3个案例、2段对话（每段6—10条）；去掉私有原文、真实附件路径、虚构认证和成交保证；独立JSON不创建users/rooms/messages。
- [ ] 实现GET examples列表/详情和独立前端入口；生产不提供示例写接口/公用登录口令；卡片、详情、聊天顶部全程显示示例标记。
- [ ] 抽出可复用消息呈现组件，保留真实发送/附件/加密入口；只读示例不能误触发送或调用真实room API。示例CTA只带“需求类型/交付模板”生成本人草稿，不保留example_为目标服务者。
- [ ] API尝试邀请/发单/发消息/建订单引用example_均拒绝、哈希/计数不变；浏览器查看示例后切真实收件箱仍显示真实空状态、不产生未读；新增测试通过。

**Deliverable:** 有用的示例内容和对话，但正式用户数据、权限和工作流不靠示例代替。

## T8：需求草稿、真实消息与发布联系衔接（P4）

**Files:** 新增 `server/domain/journey-context.mjs`、`server/domain/message-delivery.mjs`、`src/modules/message-delivery.js`、`tests/domain/journey-context.test.mjs`、`tests/api/message-delivery.test.mjs`；修改 `src/modules/task-drafts.js`、`src/pages/publish.js`、`src/modules/redesign.js`、`src/app.js`、`server.mjs`、`server/routes/redesign.mjs`、`tests/api/redesign.test.mjs`、`scripts/test-portal-ui.py`。

**Interfaces:**
- `validateJourneyContext(input:Object,content:Object,store:Object):JourneyContextV2|null`，限制数组/长度/合法ID；goal≤500字、deliverables每项≤200字、budgetNote≤200字；删除或失效引用返回可识别字段错误，不删除草稿。
- `publicJourneyRefs(journey:JourneyContextV2|null):Object|null` 仅文章/行业/应用/模型ID，绝不输出私人目标/约束/偏好服务者。
- `createDraftFromContext` 兼容原参数，增加可选 `journeyContext`；调用 T4 merge，不覆盖已有手填字段，仍保留 requestId 和7天过期。
- `POST /api/demands` 新增可选 journeyContext，原 context 和新字段由服务端规范化；幂等指纹涵盖新字段，公共任务只投影来源引用。
- `persistMessageOnce(store,{roomId,senderId,clientMessageId,payload},now):Message`：先验证参与者/非示例，再按room+sender+clientMessageId去重；同ID不同payload409。
- `sendPendingMessage({roomId,clientMessageId,payload}):Promise<Message>`：payload创建后固定；有界重试复用相同内容/ID；显示发送中/已保存/失败，只有服务端确认才算已保存，不假造已读。

- [ ] 先写测试：旧草稿可读；报道＋模型背景保留；手填不被覆盖；跨账号草稿隔离；引用失效不丢文本；公共DTO不泄漏私有备注；同requestId不同新背景409。
- [ ] 运行 `node --test tests/frontend/journey-context.test.mjs tests/domain/journey-context.test.mjs tests/api/redesign.test.mjs` 记录新增行为失败。
- [ ] 实现草稿与服务端双校验；发布页有目标/交付物/约束/候选/背景摘要，预算和类别须用户确认；从选型跳转本身不创建任务。
- [ ] 实现游客登录接续、取消返回、提交加载/失败保留输入、确认离开；退出登录不让下一账号看到旧草稿。
- [ ] 发布成功展示“邀请所选服务者沟通”及明确对象，用户点击才调用邀请接口；创建空会话不等于发送消息或生成订单，示例服务者不能邀请。
- [ ] 为回包丢失、相同ID并发20次、同ID不同payload、断网恢复、切账号的过时响应、他人room越权写失败测试；实现消息持久化/幂等、退避轮询、待发送状态，附件完成动作也使用去重ID，保留原加密设备边界。
- [ ] 运行 `node --test tests/api/message-delivery.test.mjs`，以及前述背景/API测试；浏览器三个完整路径真实走服务端；两个独立上下文的新建普通账号双向发文字/图片/文件，刷新/登出重登/重启后可恢复。不用demo快捷登录作为生产闭环证据。

**Deliverable:** 三个用户目标真正连通；用户始终能检查并编辑自己的需求。

## T8a：真实报价与合作交付状态（P4）

**Files:** 新增 `server/domain/collaboration-order.mjs`、`tests/domain/collaboration-order.test.mjs`、`tests/api/collaboration-order.test.mjs`；修改 `server.mjs`、`src/app.js`、`src/modules/order-list.js`、`server/routes/redesign.mjs`、`scripts/test-portal-ui.py`。

**Interfaces:**
- `submitTaskQuote(store,{roomId,sellerId,amount,scope,deliverables,requestId},now):Quote`：04规格room.quotes不可变版本、CNY整数分，校验角色和金额；保留旧quote接口的兼容响应字段。
- `createCollaborationOrder(store,{roomId,buyerId,quoteId,requestId},now):Order`：workflowVersion=2、settlementMode=offline、paymentStatus=not_collected_by_platform；引用由接单者提交且有效的报价版本，金额和范围从服务端报价取值。
- `transitionCollaborationOrder(order,{actorId,action,expectedVersion,requestId,delivery},now):Order`：04规格角色/版本/幂等；action为confirm_scope/deliver/accept/request_cancel/confirm_cancel，不能模拟资金入账。
- `POST /api/orders`生产默认创建v2；`POST /api/orders/:id/actions`执行动作；旧advance对v2禁止绕过校验，旧记录保留只读标识，不补写付款。

- [ ] 写失败用例：接单者不能替发布者确认范围/验收；发布者不能替接单者交付；无有效报价不能直接指定金额建单；相同requestId不重复，旧版本409；单方不能在进行中强制取消；示例ID400；无接口能伪造已托管。
- [ ] 运行 `node --test tests/domain/collaboration-order.test.mjs tests/api/collaboration-order.test.mjs` 先确认失败。
- [ ] 实现真实报价版本、报价失效409、订单快照、CNY整数分、操作审计和幂等；新UI使用合作确认/交付/验收文案，不显示模拟保证金或假支付成功；未接入资金不显示收费/托管按钮。
- [ ] 迁移演练保留所有旧ID/消息/附件；旧资金模拟记录明确标历史演示，无法确定性质的记录标待核实只读，不自动转成真实支付；空库与已有库都验证，计数和恢复说明完整。
- [ ] 两个正式fixture账号完成真实报价→确认范围→交付→验收，另测双方取消；刷新/重启后状态一致。运行新测试及受影响旧角色权限回归，不能只修改测试期望来保留假支付流程。

**Deliverable:** 所有展示给真实用户的合作动作实际落库，资金能力边界明确；旧demo订单不阻碍真实合作。

## T9：安全、负载、恢复与整体验证（P5）

**Files:** 完成 `scripts/test-portal-ui.py`、新增 `scripts/measure-portal.py`、`scripts/test-production-readiness.mjs`；修改相关受影响用例；记录 `execution-log.md`、`content-register.md` 及新截图/测量目录。

**Interfaces:** `measure-portal.py --base-url <candidate> --output <private-or-docs-output> --runs 5`仅采公共页面，输出明确测量条件和中位数，不可用指标写unavailable。`test-production-readiness.mjs --fixture-root <independent-test-dir> --concurrency 20 --duration-seconds 300`启动独立服务/数据，强校验路径不等于生产数据目录，运行04规格负载和故障注入；输出脱敏结果，不采登录cookie、邮件/聊天/草稿原文。

- [ ] 依验收矩阵A01—A40/V01—V10/S01—S12逐项标证据；D4是必做，不得标范围排除；未测浏览器或依赖单独说明，关键发布阻断项未测视为不通过。
- [ ] 运行 `node --test tests/domain/*.test.mjs tests/frontend/*.test.mjs tests/content/*.test.mjs tests/api/*.test.mjs`，所有受影响用例通过。
- [ ] 运行 `python3 scripts/test-portal-ui.py`、`python3 scripts/test-redesign-ui.py`、`python3 scripts/test-rankings-ui.py`、`python3 scripts/test-ui-regressions.py`和现有图片/文件消息专项。更新旧演示测试以区分历史fixture与真实v2业务，不能依靠生产demo权限让回归通过。
- [ ] 记录四视口、登录注册全部状态、键盘/触摸、200%缩放与reduced-motion；明确至少一次断网/源图失败/旧内容快照/异常值数据核查。
- [ ] 同 P0 条件测首页/榜单/对比各5次；对照预算和现场/实验室指标定义，修复回退，记录仍受上游影响的项目。
- [ ] 逐项核验真实资讯、媒体依据、AI对应和案例授权；不能用通过fixture测试代替真实内容审阅。
- [ ] 在独立候选环境执行production-readiness脚本：20并发5分钟、1000任务/10000消息数据、相同幂等ID并发20次；正常请求5xx=0、无重复/丢写/坏JSON、读p95≤1秒/普通文字写p95≤2秒，保存原始结果与环境，不用业务计数近似代替一致性校验。
- [ ] 演练断电式进程终止、磁盘写失败、锁冲突、源站/翻译超时、重启及完整备份恢复；确认失败不报成功、已确认记录不丢失。证明单写进程部署约束，性能不通过需修复或提出存储变更后更新计划。
- [ ] 核验正式HTTPS、真实邮件注册、正式operator权限；邮件只向运营者明确指定并同意的测试收件箱做受控验证，不打印验证码/邮件地址或用模拟验证码代替上线证据。
- [ ] 核验3/3/2示例以及真实两普通账号端到端，检查公开和bootstrap无他人邮件、示例不进入统计、未授权附件/消息不可读、全程无假支付或假已读。

**Deliverable:** 可审核的真实业务候选、安全/并发/恢复证据；任何04规格阻断项未通过不得标记“可上线”。

## T10：候选构建、发布审核和回滚（P5）

**Files:** 根据最终变更更新 `README.md`、版本和发布记录；使用现有 `scripts/build.mjs`，不手工只改 dist。

**Interfaces:** `BUILD_DIR=<项目内dist-staging目录> node scripts/build.mjs` 已支持；候选与生产使用独立业务/公开内容数据路径，端口不同。仅完整任务通过后才触及现有生产 dist 与服务。

- [ ] 用候选构建运行冒烟与截图，核对 source/dist 模块完整性、静态媒体和CSS引用；旧路由深链接不404。
- [ ] 形成发布清单：版本、文件、中文队列/会话/真实服务者和v2合作订单兼容、定时任务、TLS/SMTP/运营角色/备份、业务保留证明、回滚路径；示例无登录口令、无管理员、无真实写入入口。
- [ ] 提交候选结果供用户审阅；按届时授权执行发布。当前本稿批准仅启动更新工作，若届时仍要求上线前审核，等待最终候选审核后再切生产。
- [ ] 发布时备份应用、业务/会话/中文运营队列、公开内容与附件；在候选演练迁移后安排短写入暂停、排空处理中请求，禁止新旧两个Web实例同写业务JSON。迁移中失败可恢复，原数据保留；重启后解除写暂停并验证。
- [ ] 与已有榜单写锁/revision协调，暂停旧采集进程后切配套版本再恢复timer；后台publish/withdraw不被采集覆盖；旧缓存页面提示刷新且保留未发送/未发布输入，不突然丢草稿。
- [ ] 切换后只读确认游客页、私有接口401、三步路径和原业务健康；记录服务与定时任务状态。生产不运行会写数据的演示测试。
- [ ] 回滚目标必须保留T0a正式权限/示例隔离等安全修复，不退回可用默认demo管理员的旧版；必要时回滚界面和只读公开功能、暂停新增业务写。保留发布后业务记录，不能用旧整库覆盖；队列/会话/状态机不兼容先停止相关写入并按演练修复。

**Deliverable:** 经批准发布或保持预发布候选；有可实际执行的恢复记录，不把“已构建”表述成“已上线”。

## 2. 需求到任务映射

| 用户要求 | 任务 |
|---|---|
| 调研交互与极简配色 | 研究报告；T1、T9 |
| 操作、过渡、手机体验 | T1、T3、T6、T8、T9 |
| 全中文、通俗能力小标题、图片和AI Logo | T2、T2a、T3；中文审校及真实后台为必要交付 |
| 手机双列、桌面多卡片 | T1、T3、T9，正常375px两列/768—1199px三列/≥1200px四列 |
| 优质排名、数据交互和详细可视化表 | T5、T6；保留真实来源与原始尺度 |
| AI能做什么→选AI→找人实现 | T3、T4、T5、T7、T8、T8a，真人和真实业务必做 |
| 服务者/案例/消息有示例 | T7a，3/3/2独立只读示例；T8真实消息另行验收 |
| 所有开放功能真实、安全、稳定 | T0a、T2a、T7、T8、T8a、T9、T10；无demo登录/假支付，权限/负载/恢复为发布门槛 |
| 本轮仅重新理解并修订计划 | 本轮不执行任何实现任务，文档与审核包除外 |

## 3. 本稿自审记录

- 页面、按钮契约、数据字段均有所属任务；界面布局同时依赖媒体数据和真实素材，不仅写CSS。
- 新字段名统一使用 entityId/productEntities、journeyContext、preferredExpertId；原任务context保留兼容。
- Public DTO不暴露完整新草稿；服务者联系需要私有邀请映射接口，不能拿不存在的公开ownerId调用旧rooms。
- 300/60秒源更新已存在，计划保留；AA无密钥仍手动；没有承诺新增来源已实时接入。
- 没有把旧版本测试通过、实验室测量或第三方官网说明当作新版本完成证据。
- 所有实现步骤待用户批准；没有在本轮创建产品模块、改依赖、采集数据或发布。
- D1—D5已落实，不再有手机单列或D4可选的实施分支；原调研结论受用户最新要求修订。
- 中文内容有持续运营后台和发布幂等，翻译未配置可人工处理，不以纯英文或静态demo凑完成。
- 正式合作确认/交付与资金收付区分；未接入能力不上假按钮；示例和真实消息分别验收。
- 安全与稳定要求有具体任务和阻断证据；文本不承诺绝对无漏洞、无限容量或无备份恢复点限制。

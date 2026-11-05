# 觅解 AI 三栏目与评论改版总 Plan

状态：Approved。2026-11-05 用户逐项审核通过 v2，并明确“可以开始干活了，一直往下实现吧”。批准 A1→A2→B→C→D→E 在 feature/three-sections-comments 实施、验证、Review、提交与推送；不授权生产部署或生产数据库迁移。

补充验收：B 覆盖旧授权案例的稳定 contentId 与取消授权后的评论访问拒绝；A1 覆盖撤回后模拟数据库不可用时拒绝旧投影/缓存重新公开。无法确认最新状态时失败关闭。

关联：[已确认总 Spec](spec.md)。基线：main@fd9e7ad。实施与提交分支：feature/three-sections-comments。

## 1. 用户可以验收的交付顺序

| 开发包 | 用户获得的结果 | 前置 | 对应原任务 |
| --- | --- | --- | --- |
| A1 三栏目与分类 | 可分别了解 AI、查看应用、选择使用路径；方向/主题/行业筛选、真实可用的分类纠错入口，保留旧入口 | 无；确定统一身份和旧资讯兼容规则 | T01 |
| A2 搜索推荐与基础统计 | 标题/标签相关性、任务同义词、可解释推荐、最小事件和统计基线 | A1 的分类、稳定身份及公开状态 | T03 基础部分 |
| B 正文下评论 | 在每篇现有公开资讯及授权案例下阅读、评论、回复、举报；有真实后端与运营管理 | A 的公开对象契约 | T07 中前置评论部分 |
| C 内容工作台与时间轴 | 编辑能真正保存、审核、发布、更新和撤回内容；读者可查看有来源的大事记 | A；复用 B 评论 | T02 |
| D 应用教程、作品、案例与需求联动 | 按具体任务查看输入输出、教程和授权成果，找到仍招募的相关需求 | A、C；使用 B 评论 | T05、T06 |
| E 独立轻论坛 | 邀请成员投稿经验/作品/问答，公开阅读，评论、搜索、举报、审核及站内回复通知可用 | A–D 的分类、公开状态、账号与评论基础 | T07 其余部分 |

A 仍是“三栏目、分类与发现”这个交付阶段，内部拆成 A1→A2 两个可独立验证和提交的小包；总顺序为 A1→A2→B→C→D→E。A1+A2+B 为首批核心交付；C+D 为第二批；E 最后交付。每包完成自身 Spec/Plan、自检、实际验证与一次独立 Review 后形成稳定提交，不把整站修改混成单一提交。已批准总范围内的子任务默认不再重复请求 Plan 审批；状态如实记为“按总 Plan 推进，未要求单独人工审批”。

高级搜广推和闲鱼支付不成为这些包的前置条件。T04 统一闲鱼账号方向保留为独立条件待办，不能借本总 Plan 开启真实收付。

## 2. 现有事实与可复用部分

| 判断 | 源码依据 | 影响 |
| --- | --- | --- |
| 可复用主导航和路由机制 | src/modules/redesign.js、router.js | 调整顶层归属，兼容既有 view、id、筛选参数 |
| 可复用榜单、对比、任务、聊天、合同 | src/pages/rankings.js、models.js、compare.js、market.js、trades.js、src/app.js | 保留能力，仅重组入口；不改资金状态 |
| 可复用原图、采集、刷新 | server/content/news-media.mjs、news-refresh.mjs、src/modules/news-card.js | 严守对应原图要求，不用生成图或默认图冒充报道图片 |
| 搜索与规则推荐需要扩展 | server/routes/redesign.mjs | 保留现有查询，新增正交分类、标题/标签相关性、规则解释 |
| 内容工作台需补后端 | src/pages/editorial.js 请求的 news-localizations/news-options 未见路由处理 | 前端表单不等于已具备 CMS；需从持久化和发布状态补齐 |
| 案例已有真实授权机制 | server/routes/providers.mjs、server/domain/provider-public.mjs、src/pages/case-editor.js | 扩展关联字段，保留授权、公开服务者和版本门槛 |
| 评论和论坛需要新增 | src/、server/ 检索未发现公开帖子或评论处理 | 新增持久化、权限、审核、通知及测试 |
| 可复用隔离测试 | tests/helpers/test-server.mjs、tests/api/redesign.test.mjs | 临时库、随机端口；禁止生产测试数据 |
| 构建脚本存在 Windows 路径问题 | scripts/build.mjs 使用 dist.startsWith(root + '/dist') | 本机最小路径表达式验证为 false；先作跨平台边界校验修复，不移除输出目录限制 |

已读 README、package.json、AGENTS.md、docs/DEVELOPMENT.md、DEPLOYMENT.md、TRANSACTIONS.md 及相关源码。指定调研目录 docs/product/2026-11-05-development-priorities 在本副本缺失。当前仅静态核查和本机 Node v24.13.0/路径表达式检查，尚未运行构建和业务回归，不报告测试通过。

## 3. 共享工程契约（本 Plan 提交审核的方案）

### 3.1 分类、页面与旧链接

- applicationDirections 为多值应用方向：research 科研、creative 图文创作、writing 写作、operations 运营、development 开发、office 办公组织。
- contentType 为内容形式：news、tutorial、work、case；社区帖子独立为 post，另有 experience/work/question 子类型。
- topic 为资讯主题：company 大厂动态、research 前沿研究、release 模型发布、industry 行业新闻；未知进入待分类，不凭空填写。
- industryIds 沿用既有行业 ID；厂商/AI 实体沿用 entityIds。不得将上述维度混用，禁止复制文章来实现多方向展示。
- 人工分类是独立覆盖记录，含 revision、操作者、更新时间和规则版本。采集结果按稳定 ID 合并；不能覆盖有效人工分类。无充分依据的内容保留待分类，允许运营纠正。
- 根地址 /（无 view 参数）和 ?view=home 展示新版聚合首页，包含三个平等栏目入口及内容预览；不自动跳转某个栏目或要求登录。显式 ?view=info 保留原资讯列表，不重释为首页，也不重定向丢弃 q/category/industry/page 等旧参数。
- 新增 view=learn（AI是什么）、view=applications（AI能做什么）、view=use-ai（我想使用AI）、view=timeline（大事记）；view=article、rankings、models、model、compare、industry、market、task、guide、expert、case、rooms、orders 等旧路由继续支持，不默默丢弃 id 和筛选。无效 view 明确回到 home，不把无效 id 当作合法首页内容。
- 新栏目页使用显式子入口展示榜单、资讯、应用、工具和任务；不要求读者按固定漏斗浏览。社区为贯穿入口，不挤掉三大一级栏目。
- 新筛选写入 URL；维持 category 等旧参数语义，旧值不能直接重释为新主题。表单、分页和刷新保留有效筛选，返回恢复位置。
- 顶部高亮由唯一的栏目归属函数确定，不依赖 DOM 或上一个页面：home/个人/消息/订单不高亮三栏目；learn/info/article/rankings/timeline 归“AI是什么”；applications/industry/case 和 tutorial/work 详情归“AI能做什么”；use-ai/models/model/compare/guide/market/task/expert/publish/provider-edit 归“我想使用AI”；community/post 使用独立社区状态。资讯变教程后高亮可变化，但 contentId 和评论不能变化。
- 详情归属依据服务端公开 contentType；不得把“从哪个入口进入”作为身份或内容归属。初次进站只 replaceState 规范化；点击有效导航才 pushState，popstate 不再 push；保存各历史项的筛选与滚动位置。浏览器后退/前进恢复一致页面、URL 和高亮，不反复插入重定向历史。

### 3.2 持久化与公开状态

- 复用 Node 内置 node:sqlite，新建独立 publishing.sqlite（默认位于 DATA_PATH 同目录），保存编辑覆盖/版本、评论、举报、论坛帖子、通知和最小事件；与 trades.sqlite 及资金账本完全分离。
- 原始资讯、模型、榜单仍由 content-store.json 及现有采集锁管理；原账号、任务、聊天仍在既有业务库。不得为了这次改版搬迁所有历史数据。
- 按开发包递增数据库 schemaVersion，事务内执行迁移，幂等初始化；升级前备份，遇到未知更高版本明确拒绝写入。禁止自动降级或清库。
- 原始采集记录加已发布编辑覆盖构成公开资讯，草稿单独存储。公开读取和评论父对象校验使用同一 resolver；不得让采集刷新重置撤回状态。
- 状态为 draft → review → approved → published，可 rejected/withdrawn。维护 workingRevision 与 publishedRevision；更新草稿时旧公开版继续可读，发布新版本时原子切换。withdrawn 后所有公开读取立即不可见。
- 审核/发布采用 expectedRevision 冲突检测；审核版本与发布版本必须一致。编辑修改后不能继续发布旧审核状态。预览仅向作者或正式运营人员开放，no-store，不使用可公开猜测的预览链接。
- 发布内容与草稿采用字段白名单 DTO；未发布正文、授权材料、内部审核意见不进入公开列表、详情、搜索、推荐、评论、相关内容或静态缓存。新接口默认 no-store，撤回后不可因缓存继续公开。
- 原始 ID、原始来源日期和编辑日期区分；原创可无外链，但需作者/责任编辑、内容形式、权利说明与审核状态。来源整理保留作者、原文和素材权利，不冒充实测。
- 资讯卡片继续遵守对应原报道/项目原图限制；缺原图不进入图文新闻列表。原创教程/作品可使用独立的文本卡片，不伪造新闻配图。

#### 3.2.1 旧资讯兼容、撤回与导入

- 升级前只读盘点旧数据：现有 public/news 列表集合、可访问详情集合、published===false 集合、旧 ID/原始 URL 和重复项；单独记录缺原图的详情，不能把“不在图文卡片列表”等同于“未发布”。保留数据库/内容缓存备份和盘点结果，先在隔离副本演练。
- A1 即以事务和持久 schema 标记执行一次兼容导入，不能等 C 上线再改变公开判定。原本 published!==false、通过既有详情可见条件且没有已知私有状态的采集资讯，登记 published、origin=legacy_import；沿用有效呈现和原始/本地化覆盖，不要求重新审核才恢复可读。此状态表示“升级前已公开”，不冒充新的人工审核通过。
- 原本 published===false 登记 withdrawn 并留下持久撤回标记；若发现显式 draft/review/rejected 等更严格私有状态，保持非公开；结构异常/权限不明的记录记入隔离报告，不擅自改成公开。原本 published 缺失不一律变草稿，也不凌驾已有明确私有状态。
- 迁移重复运行只补缺失映射，不覆盖状态、人工分类、修订或已存在的公开版本。对照升级前后“可公开列表”和“可公开详情”集合，除已记录异常/明确撤回外必须相同；样例覆盖缺图可读详情、旧 published 缺失、published=false、已有本地化和重复执行。
- 撤回标记绑定不可变 contentId，并经来源别名映射作用于重新采集记录。其优先级高于 raw.published=true、采集刷新、新 sourceId/legacyId、启动默认值及新工作稿；撤回不删除身份映射。只有获授权且满足审核/版本要求的重新发布能解除。
- 没有记录的新采集文章采用 origin=ingest、按现有已批准公开来源与有效内容规则进入 published，并明确标“来源摘要/采集内容”，不伪称人工审稿；公开发布开关和撤回权仍由服务端掌握。普通用户原创/投稿一律先 draft/review，不走采集兼容入口。
- C 将来源内容的工作稿和公开版接入版本体系：创建或修改草稿不改变旧公开版；更新原站素材可标 needsReview，不能覆盖已发布人工编辑版。撤回优先于任何“旧公开版继续可读”的兜底。
- publishing.sqlite 暂不可用时，文章正文只可使用有版本/有效标记的最近公开投影；评论故障可局部降级。不能绕过失效的状态库回退到原始缓存重新公开撤回内容；无可验证投影时该内容失败关闭并提示暂不可用，而不是静默当作从未迁移。

#### 3.2.2 统一内容身份与分类维护入口

- 身份登记表为每个可评论实体分配一次不可变 contentId（ct_ 前缀的不透明 ID）。资讯/教程/作品共用同一内容实体；授权案例、论坛帖也各有 contentId。entityKind 只说明底层来源 news/case/post，不能用可变 contentType 充当身份。
- 关联表保留 (entityKind, legacyId) → contentId，唯一约束防重；旧 URL、旧 API 的 id 均保留。公开 DTO 同时返回兼容 id 和 contentId；新建原创、案例或论坛帖在创建实体的事务内登记映射。
- 采集来源以经校验的原始 canonicalUrl 保留来源别名，标题变化或换栏目不换身份。URL 只作保守标准化（HTTPS 来源校验、去 fragment、主机大小写/默认端口），保留语义未知的 query/path；不按标题、相似度或域名粗合并。
- 已登记同一 canonicalUrl 出现新的采集 ID 时绑定既有 contentId；多个合法别名可指向同一 ID，但一个别名不可指向两个实体。跨来源重定向/变 URL 只有有可信来源关联证据并记录运营确认后才能增加别名；存疑不自动合并或复活撤回记录。
- 分类、内容形式、标题、编辑版本改变均不改 contentId。删除/撤回不回收 ID；不存在“把原 news 评论搬到 tutorial 评论”的运行步骤。若发现历史实体误重复，合并另作有审计的显式维护，禁止静默覆盖评论。
- A1 提供最小“内容分类维护”界面和正式运营 API，复用账号鉴权，允许按文章 ID 查找、选择多方向/主题/内容形式并清除人工覆盖、填纠错理由；使用 expectedRevision、持久 SQLite 事务和审计。普通用户/示例账号不能修改。它不编辑正文、不审核发布，完整 CMS 留在 C。
- 分类覆盖按 contentId 保存并带 manual/auto 来源；人工设置和人工“待分类”均优先，不能被采集重写。清除覆盖是明确操作，恢复自动分类时返回规则来源和版本，不用空数组偷偷等同清除。C 直接复用该表和权限，不搬迁两份记录。

### 3.3 评论与审核

- 评论的唯一父对象身份为 contentId，数据库外键指向统一身份表。API 规范参数固定 targetType=content、targetId=contentId；news/tutorial/work/case/post 是内容展示或来源类型，不是不同的评论空间。若需要兼容旧目标参数，由服务端别名表归一成同一 contentId，不建立第二份评论表或评论区。
- 现有公开文章和授权案例在 B 即接入；C/D 新增教程/作品/案例直接接同一组件；E 帖子复用该组件。任务、模型参数、合同和私聊不默认为公开帖子。
- 游客读取公开评论；未停用的正式登录用户可提交，演示身份不进入正式内容。论坛发帖的邀请条件不限制普通资讯评论。
- 首版纯文本，建议 1–2000 字；一层回复、按时间分页、作者自行删除、举报、运营隐藏/恢复及审计。暂不支持附件、富文本、点赞、复杂楼中楼。
- 默认发表评论即时可见，运营可隐藏；敏感内容治理不靠前端过滤充当审核。论坛原帖则先审后公开，避免两种状态混淆。后续若要全量评论先审，需变更状态协议并确认。
- 正常账号建议限流为 30 秒内最多 1 次、每小时最多 60 次；注册未满 24 小时或注册时间缺失的账号，首版采用至少间隔 120 秒、每小时最多 10 次、每天最多 20 次。参数可配置，依据服务端账号/时间和持久计数，而非客户端自报年龄或刷新即重置。超限返回 429 与可理解的重试时间。
- 幂等 requestId 持久化，先识别同用户/目标/正文的有效重试，再判断新增频率；同 requestId 换正文/目标返回 409。举报同一用户/评论去重，不把重复网络请求或集中举报数当成独立用户证据。
- 可审计的异常规则（如短时跨帖重复正文、堆叠外链）将该条评论置 pending，只向本人及运营可见，并明确显示待审；不进入公开计数、搜索、推荐或回复通知。规则阈值随配置记录版本，不擅自引入外部 AI 审核或上传用户文本。
- 评论状态明确 visible/pending/hidden/deleted，举报 open/triaged/resolved，记录原因、操作者和时间。单纯被举报不自动删除或封号，正式运营检查后可隐藏、维持公开、驳回举报或对账号设置有期限的评论禁言。禁言独立于论坛发帖邀请，不波及原有合同、私聊与项目履约权限。
- 正式运营人员不得审核、批准发布或恢复自己撰写的稿件/论坛帖，也不得处理以自己评论为对象的审核/举报裁决；由另一名符合正式运营条件的人处理，服务端校验不可绕过。本人可以删除自己的评论或撤回自己的稿件；只有一名运营时相关自审项保持待审，不自动通过或伪造审校人。
- 创建、回复、删除和管理在服务端验证身份、对象归属、公开状态、同源与版本；不能由请求体指定作者/运营身份。用户文本转义，拒绝超限正文。
- 删除/隐藏评论后保留“评论已删除/不可见”占位和允许公开的回复，不返回原文。父内容撤回后评论及数量整体不可见。
- 原文阅读不依赖评论存储可用；评论模块失败显示局部提示，不将整个资讯页变为错误页。私有业务库故障时继续满足现有“资讯可读”回归约束。

### 3.4 接口边界

具体字段与错误码在子任务 Spec 记录，但不扩大以下接口职责：

| 接口族 | 职责与权限 |
| --- | --- |
| GET /api/public/taxonomy | 分类定义、任务说明、输入输出与使用条件，游客可读 |
| GET /api/public/news、news/:id | 兼容旧接口，补方向/类型/主题/行业/厂商筛选、推荐解释和统一公开状态 |
| GET /api/public/timeline | 仅已审核发布的大事记；按年份过滤，原始来源可核对 |
| GET /api/public/comments | targetType=content、targetId=contentId + 分页；先解析稳定身份并检验父对象公开状态，再读评论 |
| POST /api/comments、DELETE /api/comments/:id、POST /api/comments/:id/reports | 登录发表/回复、本人删除、举报；服务端鉴权及幂等 |
| /api/admin/comments、/api/admin/reports | 正式运营人员审核、隐藏/恢复和处理举报 |
| /api/admin/content-classifications | A1 即可用的人工分类查询、保存、清除/纠错；expectedRevision、运营权限和审计，不含正文发布 |
| /api/admin/news-localizations、/api/admin/news-options | 补齐现有工作台请求；新建、保存、审核、发布、撤回及分类纠错 |
| /api/admin/timeline | 正式运营管理大事记，复用版本/发布机制 |
| /api/public/providers、cases、tasks | 保留原接口及授权约束，增相关方向/内容关联，公开需求只推荐仍招募对象 |
| /api/public/posts、/api/me/posts、/api/admin/posts | E 的公开论坛、本人草稿投稿、运营审核与邀请管理 |
| /api/admin/community-invitations | 仅正式运营向指定正式账号发放/撤销发帖资格，记录生效/到期和操作人，不开放公共自助邀请 |
| /api/me/notifications | E 的本人站内通知，按权限读取/标记，不包含私有正文 |
| POST /api/events、GET /api/admin/metrics | 最小浏览事件和运营聚合；白名单事件、限额及服务端关键事实 |

新处理器必须在 server/routes/redesign.mjs 的公开路径兜底之前注册，避免新公开接口被已有处理器直接 404。客户端表单/操作统一接入 redesign.js 生命周期，路由切换取消旧请求，避免旧文章评论写入新文章页面。

### 3.5 基础搜索、推荐和数据口径

- A1 交付方向、主题、行业和内容形式的组合筛选，保留原有关键词查询；A2 增加标题/标签高于摘要的匹配权重、有限可审阅的常见任务同义词。未知分类不自动归入最热门方向。
- 规则推荐使用方向相关性、编辑精选、质量/来源完整度、时效、去重和有效状态；返回“同方向”“近期更新”等理由及规则版本。新内容保留曝光位置，不因无历史点击永远失去曝光。
- 统一搜索可分组返回资讯/教程/作品、工具、公开人才及公开需求，不混排不同对象分数；每组继续遵守原公开规则和分页。E 再接入论坛帖子。
- 事件白名单：exposure、click、query、zero_result、read、demand_created、contact_created；后两者由实际业务服务端成功时记录。comment_created 在 B、post_published 在 E 实际完成时接入。未实施闲鱼跳转或订单能力时不产生活动事件。
- 必备字段：eventId、objectType/objectId、source、position、serverTime、clientTime（可选）、ruleVersion、requestId 和短期匿名会话标识。曝光以实际进入视区并停留为准，不把接口返回条目数当曝光。
- 原始浏览事件建议保留 30 天，匿名会话标识短期轮换，聚合保留 180 天并可清理；不保存私聊、合同、凭证、私人输入或原始搜索自由文本。查询统计记录归一化类别/长度/结果数；不建立可反查原文的词表。
- 零结果率：有效搜索请求中结果总数为 0 的请求数 / 有效搜索请求数，同一 requestId 去重；分组零结果单列。
- 内容复访：同一短期匿名会话在不同阅读会话再次阅读的比例；明确是可观测匿名标识，不能冒称跨设备真实用户留存。
- 有效联系：由服务端确认的非自联系、非演示用户项目会话创建；按项目与双方组合去重。它表示建立联系，不证明双方回复、签约或成交。
- 合作结果仅按项目事实分组：约定确认、人工核对、履约、机构回执分别统计，不混入浏览事件。未接入真实业务链路时展示“暂无可核实结果”，不编造改善百分比。

## 4. 分包文件范围、实施与验收

### A1 三栏目与分类

修改顺序：旧资讯盘点/隔离兼容导入与身份登记 → 分类持久化和最小维护入口 → 组合筛选 → 首页/三栏目/旧链接 → 移动端及返回行为验证。

主要文件：
- 修改 src/modules/router.js、redesign.js、news-card.js、src/pages/info.js、guide.js、models.js，适量修改 src/styles/portal.css、discover.css 与入口样式引用。
- 新增 src/pages/home.js、learn.js、applications.js、use-ai.js、classification-editor.js，server/domain/content-taxonomy.mjs、content-identity.mjs、public-content.mjs，必要的公开 taxonomy 配置。
- 修改 server/routes/redesign.mjs、server.mjs；新增 server/storage/publication-store.mjs、server/routes/classifications.mjs 及幂等兼容导入工具，完成本包实际需要的身份、分类和撤回持久化，不在 A1 建空统计或论坛模块。
- 修复 scripts/build.mjs 的跨平台输出目录边界；使用 path.relative 等正确判定项目内的 dist/dist-*，保留拒绝项目根、src、父目录和任意外部目录的约束。

验收：三栏目和三条使用路径在 390px/桌面可完成；/ 与 view=home 展示聚合首页、view=info 保留旧资讯；旧 URL/筛选/详情可用且高亮一致、后退前进无重定向循环；正式运营可在实际界面纠正分类、冲突返回 409、重启不丢且刷新不覆盖；分类变化身份不变；旧公开集合兼容且撤回不复活；待分类空态真实。构建路径接受合法目录并拒绝越界。

### A2 搜索推荐与基础统计

修改顺序：复用 A1 公开投影 → 搜索相关性/同义词与分组结果 → 可解释规则推荐 → 最小事件采集/聚合和运营统计。

主要文件：
- 新增 server/domain/content-discovery.mjs、events.mjs、server/routes/events.mjs，扩展 publication-store.mjs 的事件 schema；不修改 A1 的身份或公开状态含义。
- 修改 server/routes/redesign.mjs、src/modules/redesign.js 与已有新闻/模型/任务检索入口；新增必要的前端事件模块和运营统计页。
- 使用对应 tests/domain/discovery.test.mjs、tests/api/discovery.test.mjs、events.test.mjs 和前端相关性/曝光行为检查验证。

验收：标题/标签排序、同义词、多维筛选、分组零结果和新内容曝光有实际隔离样本；推荐有规则理由且不显示私有/撤回内容；有效曝光/点击/搜索幂等记录，统计区分事件、匿名标识和项目；原始查询、私聊、合同不入库，保留期清理可验证。A1 页面在 A2 事件服务失败时仍能使用。

### B 正文下评论（首批完成）

修改顺序：独立 SQLite 表及版本 → 父内容公开状态校验 → API/权限/限流/举报 → 详情组件 → 运营处理界面。

主要文件：
- 新增 server/domain/comments.mjs、server/routes/comments.mjs、server/security/content-access.mjs；扩展 server/storage/publication-store.mjs。
- 新增 src/modules/comments.js、src/styles/comments.css，接入 info.js 的文章详情、providers.js 的授权案例详情、redesign.js 的挂载/卸载和登录恢复。
- 新增 src/pages/moderation.js 及管理员入口，复用正式运营鉴权，不向普通用户显示后台。
- 在 tests/domain/comments.test.mjs、tests/api/comments.test.mjs、tests/frontend/comments.test.mjs 增加实际行为检查。

验收：游客可读并得到登录提示；正式用户可评论/回复、刷新和重启后仍存在；news→tutorial/work、改方向和换栏目后 contentId/评论数量/回复归属一致，旧 URL 与新入口看到同一评论区；相同文章重采集不新建身份；幂等不重复；越权删除/未登录写入/跨站写入被拒；新账号限流、异常 pending、举报处理与禁止自审均有 API 验证；隐藏原文不可泄漏；撤回父文后列表、数量与写入均不可访问；评论服务异常不影响原文；运营可处理举报并隐藏/恢复。未经实现的点赞、附件或编辑按钮不展示。

### C 内容工作台与时间轴

修改顺序：编辑/版本/发布存储与公开投影 → 补齐工作台接口 → 原创/来源整理表单 → 审核与撤回 → 时间轴管理和公开浏览。

主要文件：
- 新增 server/domain/publication.mjs、server/routes/editorial.mjs、timeline.mjs，扩展 publication-store.mjs 和 public-content.mjs。
- 修改 src/pages/editorial.js、server/content/news-media.mjs；移除与项目原图规则冲突的“默认配图”操作，不改变真实来源图限制。
- 新增 src/pages/timeline.js、运营时间轴管理界面；修改路由/导航、共享公开新闻读取。
- 更新 server/content/news-refresh.mjs、ingestion.mjs 的合并契约及 tests/content/news-refresh.test.mjs，确保工作稿、人工分类和撤回状态不被采集覆盖。

验收：实际完成草稿→审核→发布→新版本→撤回；并发旧版本写入返回 409；发布前后读取准确、旧公开版与工作稿互不覆盖；运营自审/发布本人稿件被服务端拒绝，另一正式运营可审；本人/运营可预览、他人不能；未发布和撤回内容在所有公开入口及评论不可见；采集重跑/重启/更换来源 ID 后撤回仍有效；沿用 A1 人工分类和 contentId；大事记按真实日期/来源浏览、无材料显示空态。首批时间轴内容只收录经一手来源核实事件，无法核实的不补造。

### D 应用内容、授权案例与公开需求

修改顺序：教程/作品结构 → 应用任务说明 → 案例方向及关联 → 双向相关内容 → 发布与评论接入。

主要文件：
- 扩展 content-taxonomy.mjs、publication.mjs、src/pages/applications.js；复用 C 工作台创作教程和作品，统一文章详情渲染与 B 评论。
- 修改 server/domain/provider-public.mjs、server/routes/providers.mjs、src/pages/providers.js、case-editor.js；保留原授权与正式公开服务者约束。
- 修改 server/domain/industries.mjs、server/routes/redesign.mjs、src/pages/market.js 和 info.js/共享详情组件，支持应用与仍招募需求的相关链接。

验收：六方向均解释具体任务、典型输入、预期输出、步骤、适用条件和限制；无效果证据不写量化收益；真实案例须有授权和来源，示例明确标演示且不计成交；关闭招募/撤回人才/案例后相关推荐消失；教程/作品/案例都有正文下评论。没有真实案例时可完成空态及隔离验证，不阻塞交付。

### E 独立轻论坛

修改顺序：邀请和投稿权限 → 经验/作品/问答草稿审核 → 公开列表/详情/搜索 → 复用评论与举报 → 本人回复通知。

邀请契约：
- 仅已真实验证邮箱的正式运营人员可以向已存在的正式账号授予发帖资格、设置有效期、撤销资格；服务端记录 inviterId、inviteeId、grantedAt、expiresAt、revokedAt、reason 和版本。首版直接绑定账号，不发送邮件、不使用共享密码或可转发的公共邀请码。
- 用户不能自助邀请、转赠资格或通过前端角色字段提权；并发操作使用版本检查。撤销或到期立即阻止新建原帖、提交/重提审核和待审稿发布，发布时重新校验资格；不能只在发帖按钮判断。
- 被撤销邀请但账号正常的用户，仍可阅读公开内容、评论和回复；可读取/整理自己的草稿，但不能提交发布。撤销邀请不自动删除其原有公开帖子，不等同封号；如内容违规，走独立审核/撤回操作并记录原因。
- 社区禁言、账号停用与发帖邀请是分离权限；禁言/停用优先于邀请，不得用重新邀请绕过治理。恢复资格需要新的显式授权，旧失效资格不复活。

主要文件：
- 新增 src/pages/community.js、post-editor.js，server/domain/community.mjs、server/routes/community.mjs、notifications.mjs。
- 扩展 publication-store.mjs、publication.mjs、comments.mjs 和 moderation.js；不复制另一套回复、举报及审核规则。
- 修改 router.js、redesign.js、公共搜索、资讯/案例/工具详情的讨论关联入口，以及既有个人中心/消息入口上的社区通知提示；社区通知与私聊消息分开查询。

验收：仅正式运营可发放/撤销邀请；受邀正式账号可投稿；未受邀/被撤销用户仍可评论所有可公开帖子，不能提交社区原帖；邀请到期/撤销与并发审核时不能绕过资格发布，既有合法公开帖子不因邀请撤销消失；自己的草稿可整理、他人不可读；审核后公开、禁止运营自审本人稿件；删除/撤回/屏蔽即时影响列表、搜索、推荐与评论；回复通知只给本人，幂等、可读标记；不能把私聊和合同放入公开索引；社区无真实投稿时不制造帖子。

## 5. 验证、风险与提交

### 验证顺序

1. 每包先以临时数据跑最小 smoke，再跑对应 domain/API/frontend/content 测试，不因单个文件变动反复整轮回归。
2. 使用现有测试 helper 随机端口和独立 DATA_PATH/CONTENT_DATA_PATH，新数据库也落在测试临时目录；禁用采集、不发送真实邮件、不访问线上写接口。
3. 构建 dist 与 dist-staging；运行 npm run test:redesign 和 Python 图片采集测试。任何 skip/fail 单独说明。
4. 浏览器检查新主导航、旧深链接、组合筛选、登录返回、评论/举报/审核/撤回、桌面与 390px 布局、键盘焦点和空态。优先现有 Firefox/WebDriver；如果本机缺工具先查找已安装的浏览器/驱动，不擅自安装依赖或把静态测试冒充浏览器验证。
5. A1、A2 分别验证和 Review 后提交；A1+A2+B、C+D、E 各批结束集中检查原榜单、模型比较、任务创建、聊天和合同资金守卫，不能因新公开路由改变鉴权行为。
6. 每完整开发包的独立 Review 记录到 specs/<包>/review.md，检查范围、边界、实际证据；若没有可用的独立审查人/工具，明确记为待审，不伪称已通过。

### 主要风险与应对

- 采集覆盖人工内容：独立编辑覆盖库，工作版/公开版分离，重复采集及并发测试。
- 草稿或评论泄漏：统一公开 resolver + 白名单 DTO，详情/数量/搜索/推荐/预览一并验证。
- SQLite 与原 JSON 之间非跨库事务：不搬迁账号和交易；每次写入读取最新身份及目标状态，不将浏览/评论记为资金事实；测试账号停用及目标撤回场景。
- 评论被路由切换或重复操作误归属：稳定目标键、取消旧请求、服务端目标验证和幂等。
- 历史资讯消失/撤回复活：迁移前后集合对照、稳定身份/别名和持久撤回标记；状态库故障不能退回裸缓存公开内容。
- 运营人员不足导致自审阻塞：不降低权限规则；明确显示需要另一正式运营审校，不用演示身份或伪造审核记录解决。
- 论坛吞掉第一阶段时间：先交付 A+B，论坛复用已验证能力，不在首批开发声望、富文本、复杂通知。
- 现有测试固定旧导航文案：按已批准交互更新期望，保留兼容行为测试，不能为通过而删除真实回归。
- 本机与现网差异：本地成功不记为上线；如后续实施现网发布，严格执行原 AGENTS.md 的备份、定时任务协调和线上核验。目前尚未核实部署访问通道，不在没有备份与运行权限时操作远程服务。

### 提交与分支

- 仅在 feature/three-sections-comments 工作，不合并或直接推送 main。
- 每包 Verify 与 Review 通过后提交稳定代码，包含对应文档和必要测试；提交前 git diff --check、核对暂存范围、确认无运行数据/数据库/凭据。
- 推送本分支供用户审核；PR 或合并不以本 Plan 自动授权。分支现已建立，但目前仍与基线相同，文档尚未提交。
- 行为版本变更同步 package.json、入口资源版本和 CHANGELOG.md；选定增量版本并保持一致，不把未上线版本标为已发布。
- 形成 handoff，分别报告已提交/推送、构建测试、浏览器、现网和真实业务状态。

## 6. 方案自检及审核状态

- 已覆盖用户五方面产品要求与“所有帖子正文下评论”；没有用独立论坛替代文章评论。
- A1 实际交付栏目/分类及维护，A2 交付搜索增强/规则推荐/最小事件；没有因高级算法后置而延后基础发现能力。
- 保留旧业务/旧 URL、来源图片、授权、隐私与 held 守卫；不将评论或人工记录算成交。
- 首批 A+B 有独立用户结果；C/D/E 分别可验收。外部支付或缺真实案例不阻塞隔离开发。
- 新增依赖为零，复用现有 Node 24、原生前端和内置 SQLite；只做必要的跨平台修复。
- v2 已获用户正式批准；逐项修订映射见 revision-notes.md。按批准范围持续实施；生产部署和生产数据库迁移未经单独授权不得执行。

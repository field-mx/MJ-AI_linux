# 应用、资讯与服务案例现状

2026-11-10，T06只读探索。本文是代码与隔离探针确认的事实，不代表下列缺口已经实施或生产数据数量已核实。

`server/domain/industries.mjs`是6行业和8场景的来源；每行业有一个app-*编辑应用示例，`emptyContent`将其放入content.applications。6示例均editorial、无evidenceUrls/relatedModelIds；输入/步骤通用，输出是期望样式而非本站实测结果。原ID应保留，不能把这些条目改称真实交付。

`view=info`由`src/pages/info.js`读取新闻、行业、榜单；行业下拉当前过滤新闻，不是独立案例目录。`view=industry&id=...`读取对应示例。新闻图文列表有原图资格门槛，缺图仍可访问新闻详情，因此新闻列表空不代表应用不存在。应用文本证据不应靠新闻封面资格决定能否阅读。

既有模型筛选的industry是强条件，但OpenRouter normalizer不提供industryIds；无行业标签模型被该筛选排除。行业适合描述工作背景，任务能力是另一维，不应把目录空结果解释成模型没有相关能力。

授权服务案例是独立业务链：`provider-public.mjs`的toPublicCase依赖真实用户自愿公开的provider；保存/发布需要正式运营、版本、授权依据和公开证据，provider撤回或停用即隐藏。它没有自动证明对应订单完成或效果属实，不能把外部教程挂到虚构provider来复用。探索未读取私有业务库，真实授权案例数量未知。

另有portal-examples的显式演示案例，不代表真实成交、收益或评价，示例ID不能作真实业务引用。以上三类材料应保留不同来源性质。

当前15来源无application/case适配器；12编辑新闻稿行业数组为空，public RSS只做commerce/software二选一映射。既有mergeSourceNews提供源身份、编辑/撤回、原日期和语义变化保护；但把应用放进同一JSON并不会自动接通来源hash、状态或前端同步。行业详情尚无独立同步控件，空应用列表缺专用恢复状态。

T06实现状态以对应spec/plan/review为准。只读探针、文件SHA、已引用原文URL与未核实项在工作区`.artifacts/mijie1109/t06/explore/`；有限第一手原文核对另存research，不能把本地标题或URL当已核实效果。

## T06 0.17.5 现有接线

上述为探索时的旧行为。新增 `config/ai-applications.json` 注册5份作者研究/教程/模型示例，并保留6条原 app-* 编辑指南。`server/domain/applications.mjs` 统一公开投影；`/api/public/applications` 支持行业+任务交叉和单条读取，行业详情接同一内容。公开内容读取无需私有业务库，不将授权服务案例混入作者材料。

`application-extract.mjs` 只解析已核实的标题、唯一栏目及同URL结构化日期；Qwen模型卡日期未知。`applications-refresh.mjs` 按来源周期核对，沿用内容锁、三方合并、条件请求与原子修订发布；源变化可自动更新原文字段，原日期/编辑/分类/撤回受保护。中文整理绑定其原文hash，来源变化后提示对应旧版。传输失败、内容待核与成功分别展示；304须已有同策略的可靠快照。

`src/pages/applications.js` 与 `application-controls.js` 提供列表/详情、筛选、单独局部刷新，按应用自身版本保护未提交条件、展开、焦点和位置。应用资料无需新闻封面资格；不提供生成封面。资讯tab和旧链接保留，应用去模型目录不带行业强筛。存储新增集合仍为schema1可选项，不覆盖真实业务数据。

本节描述代码事实；验证、独立审查、用户验收和实际发布状态仍以 T06 review/handoff 为准，不能把已接线当作全部通过。

平台账户徽标（如HF的Enterprise Article）不证明教程属于客户交付。公开分类按作者研究/教程/模型示例与本站编辑指南区分；来源说明使用可核的作者组织和内容性质。TorchNeuron初始化误标Community已校准，原捕获与独立用户外站观察均支持修正；原数字、尺度、日期和链接不变，研究facts-v3保留更正说明。

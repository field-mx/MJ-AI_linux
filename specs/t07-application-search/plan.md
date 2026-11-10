# T07 Plan

2026-11-10。承接已批准总范围，Explore/Refine完成，子方案自检通过；未要求单独人工审批，不伪记人工批准。Plan阶段未实现。

## 文件与顺序

1. config/application-search.json：来源类别/已核来源与canonical作者归属、主题有限ID映射、排序/范围说明。复用6行业10任务，不复制新行业词表；对未接入/未知、HF混合/元数据归属与仓库日期区别作明确规则。
2. server/domain/application-search.mjs及必要tests/content/application-search.test.mjs：复用publicApplications、presentNews/publicContentStatus，严格公开字段、可读无图文本、日期/类型守卫、保守canonical归组、主题/组合关键词/分页、解释性稳定排序、无浏览量及自身searchRevision。按当前快照派生，过滤撤回/未来/坏记录；不读私有库、不改原资讯图门槛或既有榜单算法。
3. server.mjs / server/routes/redesign.mjs：加载独立检索配置及实际newsSources上下文，GET公开API；保持全部原接口。tests/api/application-search.test.mjs用隔离HTTP验证查询契约、私库无关、更新/撤回/坏缓存及原地址。
4. src/pages/application-search.js、src/modules/application-search-controls.js、src/styles/application-search.css和相关frontend tests：新的info mode=search结果页、关键词/行业/任务/来源/主题/排序、范围/默认理由/未知浏览量、两主题与空/失败/恢复、局部自动同步和输入/提示/展开/焦点/位置。用已有ES Modules/样式，不新组件框架。
5. 主线程集成info.js入口/检索分支，redesign.js挂载与表单/清除/分页/全局搜索，section-navigation.js检索位置反馈；applications.js和article详情只补完整返回查询，不破坏T06全部行业/旧直接地址。明确同mode与跨mode的清除/失败边界，保留其他模块草稿和鉴权。
6. 候选0.17.6，package/index资源及CHANGELOG；更新架构/内容矩阵和handoff。进行必要单元/API、构建、完整相关回归；当前真实43RSS+11应用与canonical重复离线数据、受控HTTPS正常新增/变化/重复/异常/失败/恢复、编辑标签/撤回与索引一致、无图/未知与无指标状态实际验证，保留失败和版本SHA。
7. 集中独立完整代码Review与独立用户从自然入口检索两主题/组合条件/排序/出处/效果边界/空与更新；桌面390/320、键盘、详情刷新/返回/历史和草稿保留。用户只收目标/网址/隔离身份，问题有界修正复验，最终源码/配置/构建/实际served绑定后Commit，再T08。

## 明确公开契约与协作边界

API返回items/total/page/pageSize、facets（行业/任务/来源/主题及可用性）、meta.query/coverage/metrics/views不可用理由、sort说明、searchRevision及真实错误状态。记录包含原id、稳定groupId、kind、标题/任务或主题线索、实际产出或未知、尺度/限制、行业/任务/主题、sourceType/来源/原日期与高层核对状态、匹配/排序理由、related原ID与views=null；不返回原文长快照或内部baseline。明确来源角色、证据性质、检查成功与效果验证各自含义。

工程可分为纯检索投影/测试与UI/局部控件；server/路由/共享redesign和详情返回由根线程唯一集成。工程实现者不审自己的代码，用户不读源码/工程解释。先冻结各模块公开契约再接线，避免共享文件交叉写。

## 风险与验证

- 假覆盖/假官方/假热度：来源原文证据与有限映射、0已接入不混读取失败、views不可用、metadata日期不冒原发表，真实档案与本轮网络分列。
- 多记录同原文/撤回：归组前做公开与日期守卫，原对象撤回不被配置复活，related与原地址同步，分组数/分页与别名不夸证据。
- 默认图/原文泄露/私库：搜索用文字投影、原引预算、恶意字符串/字段类型/URL/私库损坏测试，公开读取无业务依赖。
- 重绘草稿与详情返回：同范围保留/新范围不冒充、首次失败分类占位、状态焦点稳定/不抢输入、完整查询返回、历史与退出清理；沿用T06实际教训但不重构不相关模块。
- 部署：仅本副本，保留原data/账号/消息/合同/附件/SMTP；生产连接未具备不伪上线，回退代码不覆盖后续真实业务事实。

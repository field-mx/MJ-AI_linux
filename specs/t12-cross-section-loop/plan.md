# T12 Plan

2026-11-11，承接已批准总Spec/Plan与本项Refined Spec。状态：方案自检通过；按总Plan推进，未要求单独人工审批。以下Plan完成前未实施代码，工程/用户结论待实际运行。

## 文件与顺序

1. 后端工程Agent新增`server/domain/public-reference-types.mjs`纯结构（避免循环）、`public-references.mjs`当前最小resolver及`server/routes/public-references.mjs`；按kind延迟读取内容/业务，纯内容引用不依赖私库，task/post不依赖内容目录。服务器共享`server.mjs`由root接入，agent只给export/context合同。domain/API测试核类型/归属/当前公开/明确private或未来拒绝/closed及archive允许/不泄正文与任意URL/无关库故障。
2. 后端Agent小范围扩`community.mjs`公开/本人DTO的refs标识、`community-authoring.mjs/routes`严格白名单/指纹presence/新写fresh resolver；公开projection只储存安全ID，不读无关目录；当前名字由独立resolver读取。新字段缺失与显式空数组区别，保old fingerprint，补late source withdrawal/幂等/current sources新tests。自愿作者profile映射复用`provider-public.mjs`完整predicate，作者未公开不加链接。
3. 后端Agent扩`journey-context.mjs`可选postIds及publicJourneyRefs，保旧version2顺序/模型数组旧语义；POST demands新的post及未来资讯/意向服务核验在原幂等恢复之后、fresh事务内。既有provider/case存储与交易不重构，只完善当前公共边界；必要端点API tests。未知旧task状态不改成私有/撤回，new resolver保守只信当前合法公共历史。
4. 后端Agent新增`ranking-revision.mjs`或最小同等纯helper及API三个端点rankingRevision，保数字revision；真实数据与相关来源可靠状态变更可见，无关模块/仅检查时间不影响。原分数/CI/评测解释不动。tests验证无关检查稳定、真实score/model/source状态变化、读取错误及旧数字兼容。
5. root前端新增`public-references.js`安全DTO/读/渲染与`community-context.js`本人选择目标/pending草稿流。改`community-drafts/authoring/data`及写作页/详情控制/页面：refs保存在owner稿并参与晚ACK内容比较；私有guide goal只有明确动作才复制到待发布body，绝不整包序列化。引用UI真实名称/失效/重核/移除，选资料banner明确返回现稿/取消，换账号隔离；复用原存储失败保护及登录恢复。
6. root小范围改redesign事件/待办登录流程、applications/info/models/companies/guide/market/community/providers页面与task-drafts/journey-context/task-source-references、必要局部CSS。来源按钮自然发现，不让用户填API ID；帖子到任务保原稿且附postIds；closed/归档有真实标签；无模板应用也可起中性任务稿。案例UI只做诚实命名。旧rankings版本检测改读rankingRevision且兼容数字，保输入和选择。version0.17.11/CHANGELOG/index同步。
   公共expert/case另加独立读取/控制器（例如public-profile-controls.js）：60秒及focus，当前predicate404裁旧材料/入口，输入/资料内动作保护普通重绘与阅读，退出abort，retry按钮在状态文字区外；私有provider-edit不轮询重建。原public-cases缺完成订单核验只诚实标签，不新增证明schema；案例读取失败与无案例分开。后端冻结后将此独立前端子模块交工程Agent实施，文件所有权为providers.js、新public-profile控制/数据模块及相应tests，root不并改；redesign挂载入口仍root集成，其余前端仍root负责。
7. 相关自动化与source-only检查→构建→完整套件（不与API测试并行build）→各自空临时工程/用户候选。工程覆盖跨板块/声明公开范围/慢body来源撤回/故障恢复/真实周期、桌面390/320、旧任务/私聊/公开资料与case授权边界。代码Review与目标式用户在完整子任务后集中做，问题有界复验；旧T11 401属于基线，不冒本项通过。
8. 文档/更新矩阵/问题记录、最终源/构建/served/Review SHA及原始日志、全部自有资源清理；Verify和独立Review/用户通过后稳定Commit。然后全新整站用户（fresh fork-none，新角色，未参与局部）验收任务书四人物；发现问题回本项或相关子任务有界修复，不能先宣称总完成。服务器仍未连通时如实保留发布阻断，不重复原待答问题。

## 自检与风险

- 前后端所有权明确，不互改共享入口；新resolver不引authoring写域，纯types不引业务。authoring→resolver→community纯读无回环；journey→community纯读不调用任务反向递归。task post引用只读取公开标题/ID，不递归展开整图。
- 字段presence参与新指纹；旧无refs/postIds字节保持，成功重试先返回当前已提交状态，不因后来撤回复建。新增引用不降低T10/T11 actor/字节/限频/版本限制。
- 当前名称/route服务器派生，不信client URL/label；读取失败≠撤回、closed≠private、inactive≠不存在。旧未知task字段不据此伪证公开，explicitprivate/draft/withdrawn新引用拒绝；room/order/contract/通知完全不入允许类型。
- 数据目录异常不使无引用帖子失去独立价值，引用状态单独诚实失败；编辑/草稿/输入与读稿锚点保护覆盖新引用区域，迟到响应不得清掉新refs/文本或跨账号带稿。
- 现授权案例不具平台成交核验；不新增证明字段或制造case/订单，不把展示材料dataMode live当成交。最小UI说明满足真实性边界。
- 排名观察已有真实60秒证据，修复只分离语义更新信号，不把全局timestamp hash搬成新hash继续误报；相同真实内容不抖动。

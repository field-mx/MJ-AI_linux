# T11问题记录

2026-11-11，0.17.10候选已测范围通过，未测不记通过。

| ID | 用户目标/实际与期望 | 程度 | 证据 | 修复与复验 |
| --- | --- | --- | --- | --- |
| V01 | 旧详情harness仅支持60秒帖子读取，新讨论是20秒bundle，首轮4项断言失败；应保留原隐私/输入回归并适配真实接口 | 验证适配 | 工作区t11/frontend-initial.log、frontend-second.log | harness适配真实bundle/区域/20秒，27项专项及回归通过，后续最终401/401通过，原失败日志保留 |
| CR01 | 全局搜索输入时新增通知挤出旧分页，旧卡误剪预览及动作；应另核稳定通知而非将缺页当撤回 | P2 | code-review/notification-pagination-result.json及独立probe | 增本人单条只读核对，缺页再GET该ID，仅确认不可用裁剪；503保留并提示不确定，独立原分页及503/真撤回/失焦恢复/退出复验通过，已关闭 |
| CR02 | 初次回复定位延后后，后续核对抢新header链接焦点/滚动；应尊重新交互与阅读位置 | P2 | code-review/discussion-target-focus-result.json | 定位前核当前外部焦点及挂载后滚动变化，取消过期定位意图；正常直达保留，独立原延迟导航与挂载后定位复验通过，focus/scroll250保留，正常直达仍成功，已关闭 |
| CR03 | 键盘标已读后区域重绘使按钮消失，焦点落BODY；应留在对应卡或可见状态处 | P2 | code-review/notification-read-focus-result.json | 按稳定通知/本人回复/公开回复ID恢复焦点，动作消失用卡片，卡消失用状态；外部新焦点优先，再修正native disabled blur为aria-disabled+writing守卫，原真实浏览器同卡焦点/可见位置/外部新焦点复验通过并关闭；原严格像素assert失败与18px native anchoring差异保留见review |

| E01 | 私有回复/通知状态textContent更新删除内嵌retry按钮，503后不能再次显式重试；应保留稳定恢复入口 | P2 | engineering/browser/attempt1/session-log.json实际503→解除后第二次retry timeout | 两页retry按钮移至状态p外，工程原503→恢复重试及本人页相邻、独立4case DOM有界复查通过并关闭 |

CR01–03/E01已独立闭合，U1/U2见user-issues.md亦闭合；最终401/401，原harness/旧阶段断言失败日志保留。稳定Commit在最终docs绑定后形成，未发布。

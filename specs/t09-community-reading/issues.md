# T09 工程与独立代码问题

| ID | 目标与实际问题 | 程度/证据 | 修复与复验状态 |
| --- | --- | --- | --- |
| E01 | 初次前端小测试的dialog探针把任意querySelector都当root，误判始终处于对话框；是测试工具错误，非产品失败 | 工具，终端初次3/6；其余失败输出保留会话 | 限定#redesign-content，六项通过；后续补状态测试共七项。响应mock用clone避免重复读取同一Response body。 |
| E02 | T01旧阶段断言要求社区筹备且不能有按钮，已不符合批准T09交付 | 测试过期，engineering/frontend-initial.log 97/98 | 改为实际公共GET/真实空态与写作阶段说明断言，frontend-after-stage-update.log 98/98；未删除失败历史。 |
| E03 | 满页输入期间有新帖发布，旧公开帖被挤出分页，却被当作不可见移除，12卡变11卡 | P2，工程7328真实60秒轮询观察 | 已关闭：额外详情GET仅404删卡，200保留至离焦、503明确待核。工程fresh真实60秒持焦12卡/旧12保留、离焦才新12页；独立代码实际200/503/404、输入保持及额外GET退出abort通过。 |
| E04 | 帖子标题未显式设色，实际浏览器使用默认纯蓝链接，偏离石墨/灰绿约束 | P3，工程desktop-natural-community与computed rgb(0,0,238) | 已关闭：仅社区标题石墨#263e31/hover#466a55，独立代码核颜色，工程最终fresh computed rgb(38,62,49)/none、390与320实际卡片截图/焦点可见、320宽度320。 |
| CR01 | 返回内容流的GET期间读者新聚焦页眉并滚到Y300，列表到达后通用scrollTo把位置重置0 | P2，独立code-review/return-focus-result.json | 已关闭：通用滚动加入社区返回新交互保护；独立link/button/input/normal四新context实测保持新Y300、正常恢复旧Y500/焦点/未提交筛选。 |
| CR02 | 帖子仍公开、配图已不再ready，输入期间虽取到images=[]仍保留旧图 | P2，独立code-review/media-visibility-result.json | 已关闭：feed/detail按最新公开投影先剪失效图；独立两context验证输入保持、旧图1→0、普通正文仍延后、blur新正文、恢复图1。 |
| CR03 | 输入期间先剪除撤回图片，其后公开投影恢复原A值，原signature仍A导致离焦也不重绘，图片永久缺失 | P2，独立code-review/media-visibility-early-recovery.json | 已关闭：实际部分剪除使签名失效；独立feed/detail媒体原A/B/A及整卡private/public原投影一致恢复、输入保持、离焦fresh重绘和退出无late读/paint均通过。首个新Node探针缺rect方法的工具失败另存，补mock后11项通过；完整335/335。 |

用户发现项另记user-issues.md。首轮全量330/330不含后来新增的状态测试；后续总数/版本分别记录，不相加冒充一次测试。

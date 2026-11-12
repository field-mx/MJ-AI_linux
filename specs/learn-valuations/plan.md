# 实现计划

2026-11-12：按已批准总Plan与最新样本口径推进，未要求单独人工Plan审批；方案已自检。

1. config/ai-valuations.json固定六上市公司历史表及两未上市公司官方融资公告；保存有出处初始化点/日期和范围。server.mjs仅加载配置接入既有landscape服务。
2. server/content/valuations.mjs严格解析来源，server/domain/valuations.mjs校验缓存/构造公开白名单和完整范围的合计。既有landscape.mjs采集锁与原子快照扩展日核对，会议保持月核对；失败保留/小时退避，策略变化清validator。content旧格式继续有效。
3. src/modules/learn-valuation-chart.js用局部SVG绘图；timeline-layout.js统一年份/月日坐标，learn-experience-data.js过去并行加载landscape，learn-experience.js嵌入分开的曲线与来源、现在样本市值；sections.css限定learn局部。若必要在原控制器加点位详情/撤回处理，保留原事件交互与滚动位置。
4. 补充解析/聚合/撤回/过期/未来/304及前端空错/坐标测试。实际下载核对官方公告并做隔离采集，保存失败日志，构建和现有回归测试，真实桌面/移动端浏览器检查。
5. 对完整子任务做一次独立代码与独立用户浏览器Review；修复新增问题并针对性复验。更新handoff/review后Commit，不上线。

风险：外站格式/网络变化保留带日期的可靠初始化或旧值；不同公司截至日期不能冒充同一时点，合计仅取日期一致的完整六样本；公开撤回不能退回seed复活。历史融资公告池固定，仅核对已纳入公告，不冒充自动发现所有融资。未知年份断开，年末与当年截至值分开标记。

# 实施计划

2026-11-12。方案自检：为已批准总计划中的T03内容补充，未要求单独人工审批，不扩大功能范围。

1. config/ai-timeline.json按日期追加四个经官方核实的事件与各自HTML白名单日核对规则；复用原种子/缓存/撤回合并，不重写collector。捕获来源及实际运行状态在工作区隔离证据目录保存，网页不可直取时诚实标记，不伪造成功。

探索补充：豆包官方页HTTP200、正文/日期充分，但HTML title为空。允许该源显式配置titleText，仅当正文含该完整标题时回退；未配置来源仍拒绝无标题，不放宽其他来源。这是采集接入必需的局部适配，server/content/timeline.mjs与其既有测试纳入清单，不改接口/历史合并逻辑。
2. src/pages/learn-experience.js仅为Qwen/Kimi新事件复用已有家族标识；豆包/Seedance无已授权现有标识时保留文本，不生成假logo/图片。
3. 构建、现有timeline及learn前端测试；隔离实际采集和桌面/390浏览器检查四节点/详情/来源/关闭焦点、密集节点不重叠，原估值横向联动。数据编辑不编写只镜像配置的测试。
4. 依任务书做完整子任务一次独立代码/用户Review，修复并有界复验，更新docs/architecture/ai-timeline.md及review/handoff后稳定Commit，不部署。最终预览需加载新增配置，保留真实数据/原SVG，不动原MJ-AI_linux。

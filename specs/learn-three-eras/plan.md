# 局部实施计划

2026-11-12。自检：用户明确授权新的认知页面及默认入口，承接总Plan，未要求单独人工审批；两个指标口径已提问，依赖答案的最终表述不冻结。禁止扩大到info/社区重构。

1. 保存HEAD4297d10、当前src哈希和无关路由截图基线；保留SVG原有工作区状态。只在本副本和独立临时库验证。
2. 新config/ai-landscape.json：公司位置、与既有实体/品牌关联、来源；公开指标来源与严格规则。扩展现有timeline config加入第一手ImageNet起点，按用户本轮“数据库每天更新一次”将此时间轴历史与两官方发布源统一每日到期核对（替代旧6小时/分钟门槛）；公司简介保留原每日，指标单独月度。原历史日期不变。
3. 新server/content/landscape.mjs：同一公开内容库的兼容可选landscape状态、月度来源核对和公开指标/三则资讯投影；现有API不改。server/routes/redesign.mjs和server.mjs仅接入该端点/生命周期；content-store校验新可选缓存；测试helper默认关闭新采集器。
4. 新src/pages/learn-experience.js、modules/learn-experience-{data,controls}.js：原公司/愿景/时间线可展开完整资料，默认主视图按三参考图。修改pages/learn.js只委托新视图；router默认present，section-navigation只认知内三项；redesign仅挂载/清理该controller，原info/community/globalheader逻辑不动。
5. 在既有认知样式文件追加learn-experience作用域CSS，不引新库/字体/全局变量。几何世界轮廓无国界，拥挤城市引出品牌索引，hover/focus可达且触摸可固定详情。时间轴横滚/窗口/对话框关闭与来源保留。
6. 必要自动测试覆盖路由、公开过滤/未知/来源月度节流/失败恢复/重复/原子锁及交互清理；旧认知入口测试随明确新需求更新，原公司/愿景/时间线自身验证保留。
7. 构建/完整测试/真实Chromium桌面和390/320：三页/滚轮/弹窗/hover/触摸/原入口/其他主要路由基线；真实来源捕获与受控来源更新分开，历史缓存不冒充实时。
8. 独立完整代码Review、仅获目标/候选网址的用户Agent浏览器验收，问题由原角色复验；记录review/issues/handoff与SHA，完成后稳定本地Commit，保持暂不上线。

风险：全球市场统计不可由12样本外推；图形纵向错开只为标签排版，不能冒充估值；城市不是公司注册地/国籍推断；撤回公司/新闻不因静态地图或缓存继续显示；轮询不能抢焦点/滚动或覆盖输入/弹窗；第三方故障局部保留可靠版本，必要数据未知明确可见。

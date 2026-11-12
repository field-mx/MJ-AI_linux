# 来源研究 Verify / Independent Review

2026-11-12。研究交付通过；网站估值曲线和全量数据需求尚未完成，样本替换全球口径待用户确认。

Verify：plot-candidates.py实际执行退出0，6家公司18年槽中的13个完整值及缺失传播、State的216序列×91日期逐日求和、日期/单位/输出校验通过；PNG已查看。仅文档与隔离研究脚本/产物，无产品修改，因此未重复运行旧产品构建及464测试，也不将旧结果作为数据适配验证。

Independent Review：复用原独立代码审查角色t01_code_review，按AGENTS对完整来源研究集中一次独立审查。报告在工作区`.artifacts/mijie1109/learn-data-sources-20261112/independent-review.md`；独立脚本实际解析95个公司年度值、逐年求和与State全序列，检查8份抓取/6公司HTML/4输出哈希，查看候选PNG及ICML官方PDF渲染，结果无必须修正项。`independent-verification.json`记录数值，`independent-reviewed-files.sha256.json`绑定4份研究文档与17研究产物。

主Agent在审查后按仓库/研究目录分别解析清单路径，21项SHA全部匹配。初次校验错将17个研究相对路径按仓库解析，报missing；修正校验根目录后全通过，未改动输入/图或请reviewer重复审查。原PDF/下载错误/研究日志保留。

边界：通过只覆盖来源研究。未批准样本替代全球、未核定CMC正式使用授权，State短历史/变动样本/未核实项限制仍在；IPO原始出处、同口径会议数、地图及资讯正式适配仍须继续。没有部署、业务数据写入、依赖变更或产品提交。本次稳定提交仅保存研究文档和最新需求状态。

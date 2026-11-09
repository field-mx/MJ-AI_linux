# 大事记内容 Plan

按已批准总Plan和本次明确内容授权推进，未要求单独人工审批；方案自检通过。

执行完成：78条有来源目录、图文卡片、维护/导入、188 Node + 6 Python、双构建与双浏览器验证，Independent Review Passed。CLI只读/备份问题定向修复并复核；具体证据见review.md与handoff.md。

1. 按年代检索论文/机构/官方公告，建立config/ai-timeline.json：稳定事件ID、真实eventDate及精度说明、类别、摘要/意义/限制、来源标题/机构/链接、核验日期。只写有来源支持的事实；优先一手，来源不足不填。
2. server/domain/timeline-content.mjs集中校验年/月/日与目录；扩展publication.mjs的时间轴字段与日期校验，来源字段公开白名单。scripts/import-timeline.mjs仅显式导入本仓库.execution下本地预览库，默认dry-run、应用前SQLite备份；只新建目录ID，跳过一切既有记录（包括撤回）。来源目录导入标记user_authorized_catalog和资料核验过程，不冒充常规CMS人工审核。
3. server/routes/editorial.mjs返回年份/类别/可选分页与筛选；src/pages/timeline.js展示详尽内容/日期精度/来源和核验边界；content-workbench.js允许维护新增字段。普通人工时间轴继续原审核与撤回机制，数据库故障拒绝公开。

最新呈现细化：三类为tech/concept/model，白话短文与熟悉场景取代专业指标；概念卡标记dateRole=reference。新增src/modules/timeline-visuals.js代码原生SVG流程/图像/对话等示意，复用ranking-identity已有许可Logo；新增timeline.css，筛选URL含类别/公司/年份/关键词/排序/页码，移动端单列。所有图示明确“科普示意”，不伪称真实输出或实验图。
4. 有意义的domain/API/前端测试验证日期、来源、幂等与撤回；只读Agent按包集中核对目录事实/日期和代码，必要时定向复核。通过后应用本地预览、实际Chrome/Edge截图和筛选验证，提交同步原分支。禁止生产部署/迁移。

风险：旧资料只有年/月；公告时区及预印本/期刊日期不同；厂商宣传与客观结论混淆；导入误覆盖人工编辑；未发布资料泄漏。对应通过显式精度/日期口径、一手链接、保守措辞、仅新建与公开状态白名单验证。数量服从证据，不以填满年份为目的。

# 接续记录

更新日期：2026-11-10（Asia/Shanghai）。当前阶段：T01 候选通过，开始 T02 的直接代码探索与任务规格。T03–T12 尚未开始；未上线、未提交或推送。

## 已完成

- 已读取完整工程任务书、两份引用报告、接手提示词、工作区及仓库 AGENTS、README、开发/内容/部署/交易说明。
- 已核对 main、HEAD fd9e7ad23b7fc652ebc3893b5e484f2943acf945、版本 0.16.0；写文档前工作区干净，原 MJ-AI_linux 未触及。
- 已核对路由、导航、来源/更新、权限和支付主要调用点；明确源码存在不等于浏览器实测通过。
- 已建立总 spec.md、plan.md。2026-11-10 用户回复“那你检索安装一下这个SKILL `extract-design-system`，然后审核都通过”，总 Spec/Plan 获人工批准；子任务未要求单独人工审批。
- T01 代码已实现，新候选版本 0.17.0；无参数首页 learn，原 info/榜单/任务等语义保留。后续内容明确筹备状态。
- 复现并修复 Windows 构建/静态路径、fs.cpSync 环境失败；受校验 SVG 按 Git 原对象恢复，未变更素材 SHA 声明，新增 -text 以保持字节。
- `npm.cmd run build` 退出 0；`npm.cmd run test:redesign` 138/138 通过，无跳过；Python 图片测试 6/6 通过；最后导航/路径安全定向检查 5/5 通过。日志在工作区 `.artifacts/mijie1109/t01/`，失败基线未覆盖。
- 独立代码 Reviewer 报告无必须修正问题，实际定向 8/8 及 diff --check 通过，后续账户修复增量复核通过。
- 独立用户 T01 验收通过，实测1440/1024与390/320视口、旧地址样例、登录/草稿/历史与键盘；两项P2修复及草稿离开疑点均已独立复验关闭。详细报告在 .artifacts/mijie1109/t01/user/acceptance.md，问题记录见 specs/t01-navigation/issues.md。

## 执行条件

- `extract-design-system` 已用系统 skill-installer 从 arvindrk/extract-design-system 安装到 C:/Users/jun/.codex/skills/extract-design-system（含 references）；可在下一轮自动识别，本轮已直接读取并实际执行。
- 引用报告已在 提示词/ 提供，但 references/xiaohongshu 原始证据目录缺失，不能把报告冒充本次实测。
- Node 24.13.0、Python 3.9.13 未升级。CLI/Playwright/Chromium 只安装在工作区 .tools/design-extraction；产品无新增运行依赖。指定提取退出 0，但落地 rednote 且结果局部，证据与局限见 .tools/design-extraction/evidence/2026-11-10-xiaohongshu/README.md。
- 隔离候选由 .artifacts/mijie1109/t01/candidate.mjs 使用 tests/helpers/test-server.mjs 启动临时数据与随机端口；本轮为 http://127.0.0.1:6027（重启后必须读 candidate.json，不硬编码假设仍相同）。没有向生产写测试内容。
- 未连接 Linux 生产，也未核实服务、timer、数据与线上构建；不把历史服务状态写成本次证据。
- 本副本未配置 Git 作者，已异步询问 user.name/user.email 或现有配置位置；不更改全局、不猜测身份。T01校验稳定差异保存到本地检查点，待用户答复再形成真实Commit；不因此停止独立的已授权开发。生产连接方式也已异步询问。

## 下一步

T01 工程、独立代码 Review 和用户验收均通过，自动进入 T02 来源状态与更新底座，不重复索要人工审批。提交身份待补时以可核对检查点保留 T01 边界；后续审查只看相应任务的变化。T02完成后同样逐项独立验收，不能跳过失败/冲突/真实源证据，也不把本次批准写成未来所有验收均通过。

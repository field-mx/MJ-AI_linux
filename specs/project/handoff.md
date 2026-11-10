# 接续记录

更新日期：2026-11-11（Asia/Shanghai）。T01–T08工程/独立代码/独立AI模拟用户已测目标闭环；T07稳定80fa03a44d1963a72c8e404280136930704d1524，T08 0.17.7已稳定提交52b3afd25b559bea4bcaa99e30b4355585fdc646。最终314/314、36审查文件及16startup+137源构建+10served全过，CR01/CR02/E08-E10/U1/U2关闭。用户6841两身份2任务/1room/5消息/0order，原数据/失败/构建边界和未测范围分列；10142/6841/6307及所有自有browser/helper均已关闭，临时清理前已核绝对边界。T09已稳定提交519a30d37af20363359ea2f07f98bf8cfc0afc7e（0.17.8），工程335/335、34审查SHA、11startup+141源构建+10served+76实际browser资源全匹配，独立用户已测目标通过，全部候选/browser已关闭，按已批准总范围推进，再T10–T12和最终全新整站用户；未push/上线。生产第三次严格SSH22仍timeout、无远程执行，实际连接配置待原答复，本地授权工作继续、不重复总审批。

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
- T01已保存本地Commit `3e741e0559649ad753cc09e928d9f60005ef25bc`，由已验收检查点入索引提交，自动核对T02工作文件逐字节未变，未推送。
- T02候选0.17.1完成来源语义变化/检查时间分离、保守编辑/撤回保护、未来日期过滤、公开状态/内部字段裁剪、外部修订同步、输入与失败恢复。完整152项Node单文件并发通过，无跳过；最后公开DTO API2项另过；独立代码Review通过。
- T02真实四RSS HTTP200及真实快照离线未来日期复核通过；独立用户第一轮完成自动新增/失败/恢复并发现P2，另一位未读工程审查的新用户实际复验两处未提交输入和人工编辑冲突，桌面/手机通过。详见 specs/t02-content-sync/review.md、issues.md、handoff.md。
- T02已保存本地Commit`cb66db76dfbb3b40841e42125d401d30dcacdadc`，未推送。
- T03候选0.17.2提供10历史事件、证据/精度/意义/限制及严格官方发布分栏；历史核对与RSS自动同步、日期/编辑/撤回保护、独立公开API和局部输入/焦点/位置保护。完整157项通过，无跳过；独立代码发现4个P2均已复核关闭。独立用户真实浏览器三目标通过、25截图，见specs/t03-timeline/review.md。真实快照离线重放9历史源核对通过、DeepMind100条严格收录2；缺body源明确未测。
- T03已保存本地Commit`ec2318332c872e7907e25eb369c387e4137e8b05`，未推送。T04候选0.17.3接入12家公司、明确型号归属/筛选、原型号评测及自动来源同步；完整165项通过，两项P2独立复核关闭。用户发现P3浮点尾数仅展示修复，主/独立各8项及新访客列表/详情复验关闭；公司链路未变。独立用户3目标通过、31截图，20审查文件SHA匹配；详见T04 review/handoff。

## 执行条件

- T05候选0.17.4同一12公司/CN6，官方自述/编辑概括/未知与创办语境分离；每日保守核对、正常确定变化自动更新、原日期/编辑/撤回保护、可实际处理的正式运营异常入口与权限，普通读者无管理能力。最终全量208/208、构建、独立26文件SHA一致、用户完整轮及U1状态辨识增量通过；原失败与各轮审查证据保留。实际原文8捕获体完整离线collector重放无误报、4家无成功直连正文未测定位器，不能说实时全源已通。用户实际忽略并验证审计/重复，因隔离原文浏览器错误未采用，采用工程GUI/API/独立测试与用户范围分开。详见specs/t05-company-directions/review.md/handoff.md及工作区.artifacts/mijie1109/t05/engineering-manifest.json、user/report.md。

- `extract-design-system` 已用系统 skill-installer 从 arvindrk/extract-design-system 安装到 C:/Users/jun/.codex/skills/extract-design-system（含 references）；可在下一轮自动识别，本轮已直接读取并实际执行。
- 引用报告已在 提示词/ 提供，但 references/xiaohongshu 原始证据目录缺失，不能把报告冒充本次实测。
- Node 24.13.0、Python 3.9.13 未升级。CLI/Playwright/Chromium 只安装在工作区 .tools/design-extraction；产品无新增运行依赖。指定提取退出 0，但落地 rednote 且结果局部，证据与局限见 .tools/design-extraction/evidence/2026-11-10-xiaohongshu/README.md。
- T02–T04隔离候选及各用户浏览器均已关闭；T04最后网址`http://127.0.0.1:10684`不再是现存服务。T04源最终recovery，正常/异常/不可用/恢复已实测。真实目录+旧人工归档与受控源边界见各artifact/任务review，不当正式实时全源。
- 未连接 Linux 生产，也未核实服务、timer、数据与线上构建；不把历史服务状态写成本次证据。
- 用户给Git作者名zjq213，已从本仓库公开历史确认唯一对应邮箱并仅配置本仓库，未改全局、未推造身份。生产IP111.14.140.103两次严格hostkey/BatchMode的22端口只读连接均超时，未执行远程命令、服务和线上SHA未核实；实际SSH端口/用户名或连接配置仍待答复。证据在 .artifacts/mijie1109/access/。

## 下一步
T09已稳定提交519a30d37af20363359ea2f07f98bf8cfc0afc7e；T10候选0.17.9工程367/367、完整独立代码与AI模拟用户已测目标闭环，CR01/E01–E07/U1关闭，20startup+146源构建+12served全匹配，全部自有候选/browser清理完成；最终文档SHA增量核对后稳定Commit，实际ID见工作区t10/commit-result.json，再T11/T12和最终全新整站用户；不重新要求总审批，不提前把写作/回复或生产验收写通过。生产连接仍待原异步问题中的可用SSH配置。
T12待复核观察：既有榜单更新通知使用全局内容revision，需要实测不相关模块仅检查是否造成榜单变化误提示；目前只是调用链观察，尚未作为已复现缺陷，不在T05临时改动成熟模块。

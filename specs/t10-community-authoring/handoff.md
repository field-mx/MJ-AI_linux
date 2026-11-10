# T10 接续

2026-11-11：基线T09稳定519a30d37af20363359ea2f07f98bf8cfc0afc7e。T10候选0.17.9工程、完整独立代码Review、独立AI模拟用户已测目标通过，满足稳定Commit条件；实际ID见工作区t10/commit-result.json。总Spec/Plan已批准，子Plan按总范围自检实施，未额外要求人工审批。未push/上线。

生产111.14.140.103既有22端口三次严格SSH超时；补充02:05无凭据HTTP 80/4173均未核可达，只有WebException/耗时记录，无远程执行/部署。原可用SSH配置问题仍待答复，不重复问。Git作者配置保持repo-only zjq213，原MJ-AI_linux及暂停机器人项目不触。

实现文件：新server/domain及routes/community-authoring.mjs、原community.mjs媒体helper/隐藏排除，root单一集成server.mjs；新frontend community-drafts/images/authoring/data模块与pages/community-authoring，router/section/redesign与社区入口/CSS。protected post-edit/my-posts/community-report/community-admin标准登录返回；本设备owner+post草稿不含Base64，发布固定ID/expectedVersion/requestId，原生JPEG上传/private预览，举报snapshot与真实运营处理。没有T11回复/通知，demo/disabled拒写，不增加普通作者emailVerifiedAt门槛。

最终完整367/367、无跳过，engineering/full-unchanged-after-bad-port-20261111T032109073.log；先前末轮四API setup bad port及首轮旧dist失配日志保留，原代码API9/9与全套重过，不改helper/放宽安全。后端31基线+名称3增量、front22/23与U1九项不相加。最新build-U1-permission-copy成功；最终冷7120仅资源绑定20startup+146源构建+12served全匹配，非新用户旅程。旧7898/7449当时无startup SHA，不事后填报。

独立代码33源码/tests/需求/必要依赖已审与逐字节绑定，最终文档另有界追加。CR01真实发布ACK/新上传竞争原探针复验关闭，storage/late八断言与18断言完整浏览器闭环通过；U1权限说明仅既有记录/新入口分支变化，独立渲染与用户两项复验关闭。工程14图及自然60秒/故障响应夹具和资源轮次分列，E05窄屏/确认横排、E06非本人404不当新稿、E07服务端即时状态均过。所有原失败/工具误选保留，详review.md/issues.md和工作区t10/code-review、engineering/browser。

独立用户34图：自己UI写稿/两次自有图上传/发布/修改/举报/正式运营hide/作者withdraw/restore不强制公开，B无权改A，私有图guest401/B404及撤回公共图404；自然轮询保输入/展开。未测HTTP故障/限频/坏图9图/跨设备/公开作者时restore、未另发无图帖；工程/API负例另列。normalAPI isTest=false，所有测试正文明确隔离，不冒真实社区/邮件验证/客户研究。报告与过程在user-acceptance/，没有API/存储代替用户动作或cookie/storage迁移。

通用browser-session支持upload原生文件选择（dataURL smoke已关0）及images当前可见src/alt，旧runner不热加载，用户保留原稿另开runner做直链权限，没有偷读产品源码。T10候选脚本label分离temp，身份信息只在候选test-identities，勿提交凭据；样例图自生成，正常API不设测试开关。

清理完成：用户两browser/6context和工程8context均exit0，Reviewer含中断attempt自有进程实际核无残留。7898工程8675与7449用户31851已ACK closed/server.stop/temp清理，TTY尾进程随后仅精确自有session CtrlC收掉，终端退出1如实保留；未来artifact stdin修正后冷7120/session35812自然closed/exit0。服务旧URL均不再可用，不能误沿用。删除前全部核绝对temp边界。工程5用户/4帖/2图/1report/2events；用户5用户/1已撤回帖/2图/1report/2events；冷5用户社区全0，所有库任务/会话/消息/订单全0，纯统计在engineering/candidate-summary-*.json，不导秘密或覆盖生产。

下一步：稳定Commit后进入T11，先Initial Spec/Clarify，再只读Explore回复/关系/本人管理/站内通知/权限/限频/举报、写输入与父帖撤回衔接，细化子Plan自检后实施，不提前伪报回复闭环。之后T12及最终全新整站用户；按总批准自动推进，不停在本项。root共享main/redesign/router单一修改，原副本/暂停机器人项目不触。

# T10 实施计划

2026-11-11。承接总Plan与细化Spec；只读Explore、方案自检完成。按总Plan推进，未要求单独人工审批，不伪记人工批准。未修改旧Auth、依赖/运行时、私聊/交易或原副本。

1. 后端独立域server/domain/community-authoring.mjs、路由server/routes/community-authoring.mjs，必要共享有限媒体检查导出在原community.mjs，并使公共投影排除moderationHidden。实现本人GET/版本PUT、固定ID/幂等窗口/限频、fresh enabled actor与同源/字节边界。单一主工程集成server.mjs上下文，不与子工程同时改入口。验证正常/第二账号/disabled/demo/伪actor/版本冲突/成功重试/同key异内容/限频重启窗口/不覆盖无关记录。
2. 同一后端实现单图上传、本人预览与安全落盘/补偿、举报公开快照、去重与运营处理/审计、举报范围内媒体预览。新JSON集合兼容缺失，不改交易SQLite。验证坏类型/长度/像素/大小/异主/草稿私有/撤回公共404、metadata或文件失败/迟到权限变化、正式运营者与普通/未验证/demo/停用拒绝，隐藏后作者不能重新公开、解除隐藏不强制公开作者撤回内容。
3. 前端独立community-drafts.js、community-authoring.js（交互/生命周期）、community-authoring-data.js（私有DTO校验）、community-images.js、pages/community-authoring.js与局部CSS；主工程集成router/section-navigation/redesign及原社区header/detail入口。按owner+post ID本设备草稿保存，标准受保护路由登录返回，编辑草稿不后台公开；上传原生格式/体积处理、owner私有预览，提交与故障保输入、准确状态、并发冲突明确选择、迟到响应不覆盖新稿/账号。my-posts独立列表，本地稿与服务端状态分清；举报表单与真实运营操作可完成。
4. 所有导航/账号退出先捕获当前草稿，保存失败或上传未完成时明确提醒，不为普通已保存草稿增加无谓确认；beforeunload仅必要时提醒。公开读流/详情继续T09轮询并接写入/隐藏/恢复事件，不重构成熟任务模块或给写表单后台重绘。version0.17.9维护package/index/CHANGELOG与更新矩阵。
5. 必要domain/API/frontend状态检查、全量回归及build；隔离真实浏览器双账号完成草稿/刷新/退出/发布/访客/编辑/撤回/图片与越权，正式运营第三测试身份覆盖举报处理，桌面390/320和失败/空/恢复/重复/迟到边界。仅测试库、明确测试文字，不向生产写样例；图片为自有测试文件。
6. 完整独立代码Review与仅目标式独立用户（不读实现/成功路径），重要任务集中审查、问题有界复验；各角色候选与浏览器独立，最终关闭且核绝对temp边界。证据、问题与诚实未测范围记录review/handoff，Verify/Review通过后稳定Commit，继续T11。

关键风险与自检：新接口/字段是在已批准T10内的必要实现，原公共读API兼容；私有草稿不要求跨设备同步，本设备保留不设自动过期，不以保存到内存冒称持久。账号不加旧注册缺失的邮箱时间戳门槛，但demo不能发布真实社区内容。文件与JSON不是一个事务，必须补偿并区分未知提交；30天/500次仅技术幂等记录，不丢举报/管理/帖子事实。单进程JSON范围不夸大为多进程安全；外部生产备份/连接仍未具备，不伪报发布。范围无需新增人工审批，扩大为私聊公开或额外平台功能则必须停下来澄清。

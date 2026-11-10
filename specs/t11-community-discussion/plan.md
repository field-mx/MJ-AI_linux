# T11 Plan

2026-11-11。承接已批准总Spec/Plan及本项Refined Spec。状态：方案自检通过；按总Plan推进，未要求单独人工审批。未把此状态当Verify/Review通过。

1. 后端工程Agent负责新增`server/domain/community-discussion-public.mjs`纯公开投影、`community-discussion.mjs`写入/本人通知、`server/routes/community-discussion.mjs`及相应domain/API测试；小范围导出T10操作工具、扩限额，并兼容扩展T10举报/管理路由和DTO。共享文件server.mjs由主工程集成。先实现权限/版本/幂等/通知原子性，再举报分支。验证正常/重试/过期receipt/父帖失效/跨帖与越权/撤回恢复/限频/旧举报回归/原始字节与同源/fresh身份。
2. 主工程负责新增`src/modules/community-discussion-data.js`、`community-reply-drafts.js`、`community-discussion.js`、`src/pages/community-discussion.js`，修改community页面/controls（详情交由单一讨论生命周期）、redesign/router/section-navigation、现有举报模块与页面、必要局部CSS及app通知开关事件。工程Agent不改这些前端文件。公开父帖/回复区域与本人composer分离；存储失败、晚ACK、新输入、目标失效、账号变化、冲突不自动重置输入。
3. 双方对接响应合同后补合适的frontend/domain/API测试，版本0.17.10及CHANGELOG/index同步，构建再跑完整套件。只使用本副本与隔离测试库，无生产测试写入。
4. 工程Agent执行隔离真实浏览器桌面/390/320、A/B/运营/访客旅程、自动同步与输入保护、真实失败恢复；记录脚本、截图、运行结果、候选源hash和退出清理。主工程核验构建/served绑定，不把fixture异常测试当独立用户自然旅程。
5. 独立代码Agent在完整实现后只读Review全部子任务和证据，保存SHA绑定；独立用户Agent只接收目标/候选/身份/通用工具，不读源码/方案/成功路径，自行通过真实UI验收A提问、B回复、A通知直达继续、管理及输入恢复。修复问题后仅复查相关影响，不反复整轮审查。
6. 文档、更新矩阵、问题表、review/handoff记录实际结果；Verify及Independent Review通过后稳定Commit，继续T12。真实发布仍受原生产可用连接条件约束，未连通不伪报。

风险与自检：避免domain循环（公开投影独立不导入authoring写域）；不让T10 handler吞新me路由；新cost之和低于500；业务reply/notification不按技术receipt删除；reply报告明确目标而不改父帖；当前可见性裁剪覆盖列表、引用、通知、旧DOM；读后标记只对应一条稳定通知，不能误标并发新事件。共享文件所有权明确，阶段中不并行构建与API测试。

Review修订：CR01需要补`GET /api/me/community/notifications/:id`本人单条只读当前投影，列表缺页时核对该稳定事件；与列表同样fresh身份/归属/no-store，GET不标已读。CR02定位意图在用户已转焦其它控件或滚动后取消。这是总T11范围内缺陷修复及接口细化，自检后推进，无新增产品范围或人工审批要求。

用户问题修订：U1普通讨论重绘的交互保护覆盖整个composer（按钮/链接与提交中），不是仅textarea；离开整个form后重新读取，已确认不可公开仍即刻裁剪。U2仅同步首页现有社区入口的真实阶段说明。补相关前端回归/原用户有界复验与独立审查，并重新绑定最终字节，不扩展T12范围。

执行结论：0.17.10最终401/401，CR01–03/E01/U1/U2有界复验闭合，独立用户已测目标通过。最后读稿锚点修复后的当前字节重新绑定；最终docs只做有界补绑，不重整轮。候选未上线。

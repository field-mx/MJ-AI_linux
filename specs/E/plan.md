# E Plan

按总Plan推进，未要求单独人工审批；方案自检通过。
1. 复用publication身份/工作稿/公开快照/独立审核：新增服务端专用post作者方法，不让浏览器指定权限模式；社区邀请和禁言独立记录。
2. 公开帖子DTO、作者草稿/原帖接口、运营邀请/审核/举报；公开关联目标动态验证。
3. 社区列表/投稿/详情、共用B评论、分组搜索、文章/工具/案例讨论入口；通知只返回当前仍可访问且评论可见的本人记录。
4. API/domain/前端与实际浏览器验证完整邀请投稿审核评论通知治理闭环，独立Review后提交与推送。不得向生产写入或部署。

文件范围：server/domain/community.mjs、notifications.mjs、publication.mjs、comments.mjs、content-discovery.mjs、events.mjs；server/routes/community.mjs、editorial.mjs、redesign.mjs 与 server.mjs；src/pages/community.js（含投稿表单）、search.js、info.js、models.js、providers.js，router.js、redesign.js、discovery-events.js 及 news-feed.css；tests/api/community.test.mjs、tests/frontend/community.test.mjs、既有评论/搜索回归与 scripts/test-three-sections-ui.py。

关键假设与风险：复用现有单实例SQLite records，不新增运行依赖；外部JSON账号状态需每次验证，故障时公共搜索只能保留独立资讯/工具结果；审核/撤回必须使用同一版本，投稿不能绕过邀请；来源撤回不能从讨论或通知泄漏；运营手机导航需额外验证几何重叠。Verify覆盖这些边界，独立Review按完整包集中进行；问题修复仅追加针对复核。

完成状态：实现、实际验证、独立Review Passed，见 review.md；未单独请求人工审批，未生产部署/迁移。

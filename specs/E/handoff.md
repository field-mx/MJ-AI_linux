# E 交接

已完成实现、Verify 和只读独立 Review。候选 0.17.0-dev.6，当前分支 feature/three-sections-comments。

入口：交流社区 community、帖子 post、我的投稿 my-posts、投稿 post-editor、运营 community-admin、本人回复通知 notifications。为减少重复表单逻辑，投稿/列表/治理共置 src/pages/community.js，未拆单独 post-editor.js；各路由和服务端权限独立。教程/作品/文章/案例沿用同一评论组件。

后台复用 publishing.sqlite 的身份、records 与 comments，不引入新数据库或运行依赖。新 namespace：communityInvitation、communityMute、postReport、communityAction、notification；帖子工作稿/公开版复用 editorial/publication，身份 kind=post。普通 CMS 路由拒绝社区帖子。退回/运营撤回理由保存在 revision 与本人稿件中，公开 DTO 不输出。

发布邀请绑定已有账号，最长一年，正式运营发放/撤销，不发送邮件或共享密码。失效后允许本人整理草稿与正常评论，不能新发/提交/批准/发布；既有公开帖不自动撤回。普通用户可评论全部可访问帖子。

最终证据：180 Node + 6 Python、双构建、实际桌面/390px完整工作流及独立 Review 通过。详见 review.md 和 docs/COMMUNITY_AND_PUBLISHING.md。未生产部署/迁移，不自动开启支付或官方闲鱼 API。

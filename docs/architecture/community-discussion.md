# 社区讨论与通知

2026-11-11 T11 Explore，基线5cd95fd /0.17.9。本文先记录事实；实现合同以T11 Spec/Plan及后续实际验证为准。

- 既有公开社区有帖子、配图与作者操作，没有回复或收件人通知实体。讨论区是明确占位。
- 聊天未读以本设备readRooms和房间最新消息比较，不是服务端收件人已读状态；私聊消息及bootstrap不能当公开回复数据源。交易notifications是未开通支付回调。
- T10业务事务同步fresh读取、变更并原子写JSON，不提供跨进程锁。新回复、收件通知和成功操作receipt应在同一事务提交。
- 公开父帖必须经publicCommunityPost完整权限判定；published字段不足以证明可见。回复、回复关系、通知预览都须重新检查当前可见性。撤回本人记录不应受父帖隐藏阻拦。
- T10报告默认目标是post，管理直接改post。回复举报必须显式区分目标，不能把replyId塞进postId。历史无targetType记录保持post语义。
- 技术操作记录保留近30天/每人500条，业务帖子/举报/审计不随此清除。新增限额总和须低于500，防免费receipt淘汰有效限频证据。通知已读是业务事实。
- 公开详情当前60秒串行核对、输入时推迟重绘、确认404立即去除正文。真实讨论应使用一份父帖与回复快照，表单独立于刷新区域，避免两个异步读取互相恢复失效正文。
- 账号、同源JSON、原始字节、固定ID、版本、幂等等基础可有限复用；普通作者无额外邮箱验证要求，启用正式运营者才能管理。

后端逐项定位报告位于工作区隔离证据 `.artifacts/mijie1109/t11/explore-backend.md`，未读取或修改生产数据。

## T11候选合同（已测范围验证通过）

可选业务集合communityReplies/communityNotifications，旧库缺字段兼容空，不删改room/message。固定reply ID+author+post+不可变replyToId，version控制编辑/撤回，publishedAt保持初发。纯文本5000字，parent失效拒绝发布但本人仍能撤回。初发回复、收件通知与receipt在同一同步事务提交；父帖作者和replyTo作者去重排除self/不可用身份。业务reply存在时不能凭过期receipt再次初发，编辑/恢复不增加通知。

公开`GET /api/public/community/posts/:postId/discussion`返回原帖子item、replies分页与revision；默认30/最大40、page≤10000，未显式page时replyId定位目标所在页，selectedReplyMissing仅指当前目标不可公开。引用只给当前作者或不可用占位，不复制旧正文。

本人通知单条`GET /api/me/community/notifications/:id`也核对当前可见性且不标已读，分页缺项不能等同撤回。本人`GET /api/me/community/replies[/:id]`、`PUT /:id`写actorId/requestId/postId/expectedVersion/status与发布body/replyToId。通知`GET /api/me/community/notifications`按收件人返回当前可读actor/postTitle/excerpt、真实unreadCount与readAt，不可用预览null仍保留事件/未读。`POST /notifications/:id/read`只标本人这条通知，GET无副作用。写入同源JSON、原始100KiB、fresh启用非demo身份，普通账号无额外验证邮箱要求。

10分钟replyWrite60（初发/重新发布另受20）、notificationRead120；原cost上界150，成功receipt合计330小于500，精确成功重试免费，新key无变化仍限频。近30天/每actor500技术receipt不清理业务reply/notification/readAt/report/audit。JSON事务仍不提供多进程写锁，发布须唯一写者与一致性备份。

无targetType的旧report仍是post；reply报告带parent postId+replyId，snapshot只含当时公开回复与parent{id,title}，无媒体/私稿。管理核对report/post/reply版本，只改变实际目标；恢复不覆盖作者withdrawn，post报告图片权限保持。

前端单一讨论生命周期20秒与聚焦核对父帖/回复。普通重绘等输入结束再读，确认父帖404立即清正文与回复，回复不在一页时另查定位再判失效。owner+post本设备回复稿最多20份、不默删，发送前保存固定ID/key，晚回执不清新输入。本人回复/通知/header徽标30秒核对；本设备提醒开关只影响徽标，打开通知不隐式已读。

T11最终401/401与独立Review/用户范围见specs/t11-community-discussion/review.md。普通更新保护整个composer交互；真正失焦读稿时以主要可见表单或公开post/reply作位置锚点，状态文字更新后恢复，外部新焦点优先。已确认不可公开立即裁剪。尚未生产发布。

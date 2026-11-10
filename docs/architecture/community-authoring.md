# 社区写作：架构与权限边界

2026-11-11，T10，基线519a30d。T09公共读与原业务JSON存储沿用；真实事实及最小隔离API探针在工作区t10/explore-backend.md、backend-probe-result.json，不读真实运行库/SMTP。

## 实施前只读Explore事实

- requireAuth只核session对应用户存在，requireRealOperator核非demo/admin/emailVerifiedAt，两者都不核disabledAt；隔离探针确认停用verified-admin仍能通过旧运营GET。新社区域必须在新鲜事务中额外拒停用账号，不顺手改旧登录/交易守卫。
- 注册已经消费邮箱验证码，但注册对象没有emailVerifiedAt，不把该字段加作普通作者新门槛；运营者仍复用原真实运营权限。启动自动加入两个demo且标isAdmin，不能将demo当正式作者或管理员。
- 同源/JSON检查是若干端点局部代码，不是通用中间件。现readBody按字符串单位限长；新图片JSON必须按原始字节有界读取，不能假称原函数限制二进制字节。
- JSON fresh同步mutator/rename可复用；三方合并不能替代expectedVersion。实测旧标题可盖新标题而保新version，写域须在同一fresh事务决定账号、版本、幂等与频率。没有跨进程事务承诺。
- 登录pending navigate已可返回受保护新路由；任务草稿是本人/本设备持久化范例。社区使用独立key、草稿ID及本人图片，不混入任务草稿/私聊。
- app.js已有原生图片加载/canvas JPEG压缩经验，但函数私有且有聊天权限/保留策略；社区只借鉴原生能力，在独立模块实现固定类型、体积、像素与压缩，不导出聊天内状态或复用上传路径。
- 运营邮箱验证已有交易页入口/原接口，可复用真实角色校验；普通注册不授admin。社区举报/限频当前不存在，须在第一版开放发帖时接通。

上述“当前”均指实施前基线，不能用旧登录行为推断新社区权限。细化方案见specs/t10-community-authoring/spec.md与plan.md。

## T10当前实现

社区私有读/写位于独立community-authoring域/路由，先于T09公共路由分发；普通注册兼容，不额外要求emailVerifiedAt，新域所有私有读/写拒绝disabled/demo，运营再核正式角色。所有写同源、JSON、实际原始字节有界，body读完后的同步事务重新核actorId/账号/归属/版本，旧Auth及任务/交易逻辑不改。

| 对象/接口 | 实现与边界 |
| --- | --- |
| 本设备草稿 | community-drafts按ownerId+postId保存文字/主题/图片ID、baseVersion与请求指纹，最多20份不静默淘汰；不存Base64，不承诺跨设备。写失败时本页内存优先于旧盘副本，明确复制备份/退出提醒。已公开帖的本地修改不影响公共版。 |
| 本人帖子 | GET /api/me/community/posts及/:id；PUT /:id固定安全随机ID、expectedVersion、requestId、actorId；发布/编辑/撤回，同key精确重试返回当前已提交状态。新建须明确published，原publishedAt保持，更新/撤回不覆盖无关业务事实。既有外人403只说明记录权限，不误称账号整体停用；404只有本人的local稿或新入口new=1才可创建空稿。 |
| 图片 | POST /api/me/community/media单图，GET同/:id仅本人。原生浏览器JPEG/PNG/WebP输入转JPEG≤2MB/2048边，默认alt不带原文件名；服务端8MiB/12MiB请求、固定namespace及有限容器检查，非完整解码或杀毒。原子落盘与JSON补偿区分未提交/已提交/未知，上传不自动公开。撤回/隐藏后公共图404，本人图仍按身份可读。 |
| 技术幂等/频率 | communityOperations只保近30天/每actor500次，不存正文；首次/重新发布5次、普通写60次、上传20次、举报5次、运营60次/10分钟。只精确成功重试免费；新key即使无变化或待处理举报去重仍计请求额度，避免零cost receipt挤出窗口。 |
| 举报 | POST /api/me/community/reports，仅当前真实公开投影，私有snapshot/reporter/reason，待处理同人同目标去重，不自动隐藏。社区作者不自动成为服务者，举报不产生伪通知或回复。 |
| 运营 | GET/POST /api/admin/community/reports[/:id]，双expected版本与hide/dismiss/restore审计同事务。moderationHidden排除公共投影且阻止作者重新发布，作者仍可撤回；restore仅清管理隐藏，不强制公开作者撤回/私有状态，不改作者原发表/编辑日期。note显式标作者可见，举报人/原detail/事件不自动进作者DTO。报告专属媒体路径只读该公开snapshot授权图片，不能浏览任意草稿图。 |

界面query路由post-edit/my-posts/community-report/community-admin复用登录返回与AI社区位置；本人/运营列表聚焦/60秒核对，编辑页只更新状态/冲突提示，不重绘手工内容。发布ACK必须同时满足owner/id/base/内容一致且无新upload job，避免误清还未ACK的配图；已知提交成功后即时显示服务端已发布，本地后来内容仍未发布。不同账号重登录不接续前一账号稿。管理员失权后的已知403清除运营私有视图；服务器始终实际拒越权。

T10撤回只收回当前公开访问，不声称收回读者已看到/已离线保存的像素；不删原记录或未来回复字段。T11新增回复/通知须继续随父帖公开状态核验。本项工程、独立代码、独立AI模拟用户及范围限制见specs/t10-community-authoring/review.md，隔离样例不等于真实社区/线上发布。

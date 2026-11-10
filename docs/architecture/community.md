# 社区阅读架构与参考映射

2026-11-11。T09实施前只读Explore时，社区是src/pages/community.js筹备占位、post尚未加入publicViews；以下记录区分该历史基线与已实现读取机制。T09后community/post已经公开、支持返回UI状态；T10写作/图片/举报实际实现另见community-authoring.md。任务广场始终是独立demands实体，不能复用为讨论帖。

business-store.mjs使用同步JSON读改写、原子rename及旧快照三方合并；业务JSON与trades.sqlite职责独立。T09只读，不迁移或改写运行库。未来帖子适合可选communityPosts/communityMedia集合，缺失视为空；T10在现有mutateBusinessStore同一同步事务提交。账号只公开作者id/name，不透传email、密码、角色、联系方式。私聊附件是独立受保护资源，不能当社区图床。

参考为提供的《小红书反向拆解与产品映射》历史材料与工作区.tools/design-extraction/evidence/2026-11-10-xiaohongshu/README.md现场证据。CLI重定向rednote，颜色/圆角/阴影提取为空，不能称完整设计系统；详情遇验证停止。借鉴主题入口、响应式多列、标题/作者层级、内容与讨论同页、独立地址和返回位置。沿用觅解白灰/石墨/灰绿，不复制参考站品牌、图片、用户或强登录遮挡。文字帖不强配封面；点赞不当浏览量，不造活跃数据。

## 读取接口与数据边界

| 对象 | 约定 |
| --- | --- |
| communityPosts | id/authorId/title/body/topic/status/visibility/imageIds/createdAt/publishedAt/updatedAt/version；isTest仅隔离样例标记。published+public且有有效未禁用作者才公开，demo作者必须显式isTest。其他状态统一详情404。 |
| communityMedia | id/ownerId/mimeType/byteSize/width/height/status，alt可选。ready、同作者且有当前公开帖引用才可读；失效或异主引用不进入帖子图片DTO。文件为DATA_PATH所在目录/community-media/<id>.<由mime派生扩展>，不存任意路径/外部URL。 |
| GET /api/public/community/posts | q≤100，topic为固定六主题或all，page1–10000，limit1–40默认12；NFKC/AND关键词检索title+body。按原publishedAt倒序，同刻按id稳定排序。items只含160字摘要而非body，total/page/pageSize/topics/revision。 |
| GET /api/public/community/posts/:id | item的body正文与公开字段，revision；无权限/草稿/撤回/不存在统一404，503不伪报空。作者仅id/name，不透传email、密码、公司、权限、联系方式或私聊。 |
| GET /api/public/community/media/:id | 每次重新核验公开引用，派生固定namespace文件，仅普通本地文件；最大8MiB、尺寸≤20000且总像素≤80000000；JPEG/PNG/static WebP有限容器/尺寸/类型与实际长度检查，非完整图像解码器；SVG/聊天文件/异主/撤回404。 |

全部社区成功/错误响应no-store、nosniff。ID为1–80个ASCII字母/数字/下划线/短横线，标题≤200、正文≤20000、图片≤9；集合缺失为空，不写迁移、不播种生产。revision是公开DTO语义hash，不随登录/私聊/私人草稿或无关源检查变化。服务先分发社区路由，再处理外部content/trades路由，避免不相关缓存故障阻断阅读。

## 页面与更新

community为公开主题内容流，post有独立query地址。返回参数仅允许社区q/topic/page/limit，分享链接只含post id；不接受任意return URL。community-state只在内存保存20组UI筛选、滚动锚点与焦点，不缓存帖子正文。返回每次重新GET，浏览器历史保留已应用URL条件；同一页面会话恢复未提交筛选及语义位置。刷新页面后URL条件仍在，内存未提交筛选与位置不承诺跨设备持久。

community-controls每60秒及focus/visibility核对公开GET。相同公开语义不重绘；普通更新在输入/dialog结束后重新GET，已经确定不可见的卡片、配图或404详情立即移除。输入期间旧卡从分页消失时，额外用已有公开详情GET核验；新帖挤出分页或普通编辑不等于撤回，200保留到离焦，404才剪除，失败保留并明确部分旧入口尚未核验。这些有限请求复用同一AbortController，退出不再应用结果。局部重绘恢复仍存在的焦点/锚点；移除焦点则转可见状态说明，新外部焦点优先。失败保留当前内容并说明尚未核验，不能假装已经收到撤回；离线页面无即时收回保证。退出abort、移除定时器/监听器；图片失败单独显示状态并保留文字阅读，讨论锚点用普通焦点/滚动避免触发query路由重绘。

T10已在新鲜同步mutateBusinessStore落实作者/管理权限、幂等/版本和发布/编辑/撤回，公共投影额外排除moderationHidden，写作草稿和公开版本分开，详community-authoring.md。JSON仍无跨进程事务；图片与JSON不是一个事务，补偿不能误删已提交文件。T11回复/通知须独立实体与收件人权限，T09/T10不创造回复数、热度或未读数字。

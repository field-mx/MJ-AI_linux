# T09 实施计划

2026-11-11。承接总Plan与本项spec。状态：只读Explore后方案自检完成，按总Plan推进，未要求单独人工审批；不是新增人工批准。

1. 新增server/domain/community.mjs与server/routes/community.mjs：读取可选communityPosts/communityMedia业务集合，明确published+public才公开。列表支持q/topic/page/limit，公开DTO白名单、语义revision、统一404不可见详情；单独社区媒体目录和按最新公开帖子引用鉴权的只读图片GET，不复用私聊上传。根server.mjs由主工程单一集成，路由在其他内容路由前处理，不被不相关content读取故障阻断。验证旧库无集合为空、公开/私有/撤回/作者信息/坏输入/图片路径及撤回后不可读。
2. 新增/更新src/pages/community.js、src/modules/community-data.js、community-controls.js、community-state.js与styles/community.css：主题/关键词/分页，多列响应式图文及纯文字卡片；独立post地址，正文安全纯文本、作者/发布时间/编辑状态、图片失败可读、同页讨论阶段说明。生产不注入示例；测试候选明确标注样例。
3. 主工程集成router/section-navigation/redesign及index、package/CHANGELOG。社区与post均公开，任务导航不改业务；详情返回只回可信本地社区参数，history返回及显式返回恢复筛选、未提交输入、锚点/焦点/滚动。详情可复制独立链接且新上下文无需来源状态可读。T10/T11动作后续接入。
4. 60秒及focus/visibility重新读取当前公开API；语义相同不重绘。新变更局部结果区应用，保护输入/对话框/焦点与位置；交互期间普通更新等结束后重新GET，不套用过时排队响应。已知不再公开的旧卡片/详情及时移除，退出取消请求/监听器。失败保留当前可靠显示并诚实提示，初次失败不假装空态；退出详情再入始终重新核验，不缓存正文。图片由原生error监听显式显示状态。
5. 必要domain/API/frontend状态验证、实际生产模式候选与桌面/390/320浏览器，明确夹具和真实内容边界；新增/编辑/撤回由隔离工程控制写库，T09不增加测试写接口。完成独立完整代码Review和仅目标式独立用户验收，修复和有界复验后稳定提交0.17.8，继续T10。

关键假设/风险：现有JSON同步模式只承诺同服务进程，不能冒称多进程事务；集合缺失兼容旧库但结构损坏503，不暴露路径。媒体只允许本地已准备jpeg/png/webp且同作者、公开帖引用，不接外部任意URL或SVG。测试图片为隔离自有示意，不加入生产内容。T10上传和写入将补类型/体积/频率/管理检查；本项没有公共写入口。返回DOM尺寸变化优先保持语义阅读位置而非强求旧像素。自动传播是适度轮询及重获焦点，不承诺实时推送或已离线页面可即时收回。

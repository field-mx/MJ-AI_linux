# T02 接续记录

更新：2026-11-10（Asia/Shanghai）。状态：工程、独立代码Review与独立用户及问题复验均通过，准备稳定Commit后进入T03；未上线。

## 当前基线

- 项目唯一工作副本 E:/Desktop/AI创业/MJ-AI_linux1109，原副本始终跳过。
- 用户已批准总Spec/Plan。T01完整验证和Review通过，已从校验检查点形成真实本地Commit `3e741e0559649ad753cc09e928d9f60005ef25bc`；保留T02工作文件逐字节不变，未推送、未发布。
- 用户给Git名zjq213；从公开作者历史确认唯一对应邮箱后仅设置本仓库，未改全局。证据 .artifacts/mijie1109/access/git-author-evidence.json。
- 用户给生产IP111.14.140.103，默认22端口一次严格hostkey/BatchMode连接超时，未进入远端；已异步询问真实SSH端口/用户或配置别名。无生产写操作。

## T02 实现与验证

- 新 source-sync.mjs：语义摘要、原始日期/首次收录/检查/变化分离、保守三方合并、撤回保护、源冲突字段记录、公开来源状态投影。
- 修改 news-refresh/ingestion/public-news/news-media/source-images、公开content/status与可选CONTENT_SOURCES_PATH、前端来源与刷新状态；图片关联原题变化即时核对，安全约束不变。
- 真实4个RSS均HTTP200；InfoQ有3条未来日期，原始证据保留；当前parser按原检查时刻离线重放恰好拒绝3条，其余ID和原日期不变。见 .artifacts/mijie1109/t02/real-sources/README.md 和 offline-replay-20261110T041807220Z.json。
- 早期全回归148通过；后续151默认并发中既有business rename EPERM一次，独立5项复查通过；最终152项单文件并发全部通过，无跳过，regression-input-fix.log。未改业务算法或放宽断言。最新公开DTO API2项另通过。
- 独立代码Review曾发现verifiedAt误算变化、并发图片阶段丢更新却推进ETag、调度关闭仍显示自动更新，均已修并通过增量复核。
- 后续冲突收敛Review发现原needsReview来源丢失、旧冲突字段被新字段覆盖。现改为源冲突独立记录并合并未收敛字段，完全不修改既有needsReview；公开呈现组合两种原因。新增true/false及多轮字段收敛回归通过，最终增量Review通过，24项相关检查无跳过。
- 公开文章保留既有tags/图片出处/图片检查的明确公开字段，裁剪源快照、内部调试、编辑注记；不把裁剪内部字段误变成移除已知公开字段。

## 用户验收与正在修复的问题

- 第一位独立用户在 .artifacts/mijie1109/t02/user/acceptance.md 保存01–16证据：真实后台自动新增（无手动刷新）、输入期间焦点/文字保留、URL检索/滚动/来源展开、重复检查、失败保留及恢复、原日期稳定均有实际观察。
- 发现P2：未提交查询文字在失焦后被自动页面更新改回已提交值。已针对news同页保留更新捕获/恢复表单值、提交DOM前再次保护输入/弹窗、保留位置/展开状态和失败页面，工程真实浏览器3项通过，新的独立用户失焦自动新增复验通过。
- 该用户收尾时协作工具意外显示其他Agent审查摘要，已透明记录方法边界并结束会话；未将T02标通过。剩余输入修复/编辑冲突由未见摘要的新用户Agent验证，不给源码或工程成功结论。
- 新用户Agent两目标通过，见 user-followup/report.md：两处未提交值、模型范围、URL、scrollY和来源展开在自动新增后保留；人工标题/同一ID保留、来源差异提示、未编辑正文同步、原日期和无重复均实际通过，手机检查时间13:26与内容变化13:25可区分。浏览器已关闭。

## 隔离候选与工具

- 浏览器工具 .tools/design-extraction/BROWSER-USE.md；PLAYWRIGHT_BROWSERS_PATH指向其browsers，browser-session.mjs需tty和真实浏览器启动执行权限。
- .artifacts/mijie1109/t02/candidate.mjs 启动本机HTTPS测试源（localhost:443）与真实应用、独立来源文件、原一分钟调度和原图采集。仅子进程额外信任其测试CA，不改变系统信任、不关闭TLS/白名单/图片443限制。
- 控制stdin JSON：phase(seed/added/updated/more/final/conflict/failure)、edit（可选withdraw）、status、close。这是工程准备夹具，不提供给用户Agent当作用户操作。
- 每次启动新临时数据和随机应用端口，必须读 candidate.json。旧的1415候选在修复后需关闭并重启，不能把旧进程当最新模块；新启动会保存时间戳元数据及模块SHA。
- 最新有效候选13366，加载模块SHA在时间戳candidate元数据中；控制会话由主Agent持有。实际端口仍以candidate.json为准。工程探针attempt3通过，旧attempt失败为等待动画/选择器问题已保留日志，不冒充产品缺陷。

## 下一步

T02全部必要门槛已通过。绑定最终代码/配置/证据并形成稳定Commit，再自动继续T03，用户未要求逐项人工审批。生产连接待确认不阻塞隔离可交付工作。

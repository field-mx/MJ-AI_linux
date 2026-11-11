# 三板块重构交付与发布边界

2026-11-11；工作副本`MJ-AI_linux1109`，T12基线0.17.11已稳定bd18aca，最终本地验收版0.17.12。完整独立代码及全新四人物AI模拟用户的已测范围通过，U-01/E-01闭合，434项最终测试通过；**未生产发布**。本轮未测的外源变化、图片损坏及人才跨用户可发现性等见[整站review](../../../specs/final-site-acceptance/review.md)，不得把本地验收冒充现网更新。

## 验收入口

| 任务 | 用户结果 | 记录 |
| --- | --- | --- |
| T01 | 三板块导航、认知入口、兼容旧地址及账号返回 | [review](../../../specs/t01-navigation/review.md) |
| T02 | 资讯与来源检查/变化/失败/恢复诚实分离 | [review](../../../specs/t02-content-sync/review.md) |
| T03 | 过去时间线与近期官方版本、出处和日期精度 | [review](../../../specs/t03-timeline/review.md) |
| T04 | 公司、具体型号与归属，不混评测配置 | [review](../../../specs/t04-companies/review.md) |
| T05 | 现实/愿景、官方自述/编辑/未知及运营异常 | [review](../../../specs/t05-company-directions/review.md) |
| T06 | 行业应用的输入、方法、输出、限制与作者来源 | [review](../../../specs/t06-applications/review.md) |
| T07 | 应用/资讯检索与撤回、筛选、失败保留 | [review](../../../specs/t07-application-search/review.md) |
| T08 | 任务草稿/发布/联系与招募状态同步，保私人整理 | [review](../../../specs/t08-market-entry/review.md) |
| T09 | 访客可读社区、分享地址及公开内容边界 | [review](../../../specs/t09-community-reading/review.md) |
| T10 | 本人草稿/图文发布/撤回、举报/权限 | [review](../../../specs/t10-community-authoring/review.md) |
| T11 | 公开回复与本人通知，输入/阅读位置保护 | [review](../../../specs/t11-community-discussion/review.md) |
| T12 | 跨板块引用/问题稿/任务稿、作者自愿资料与当前状态 | [review](../../../specs/t12-cross-section-loop/review.md)，局部已测范围通过、434项最终测试 |
| 整站新用户 | 未参与局部的新Agent，以四人物自然完成目标，原问题修复后复测 | [review](../../../specs/final-site-acceptance/review.md)，本地已测范围通过/外部与未测路径单列 |

设计参考实际观察与局限在`specs/project/spec.md`及工作区`.tools/design-extraction/evidence/2026-11-10-xiaohongshu/README.md`：extract-design-system安装/CLI实际执行、局部公开页面观察与安全挑战停止分别记录，未宣称完整提取/完整复刻。全部类型的来源/周期/版本/失败/前端核对在[内容更新矩阵](../../architecture/content-update-matrix.md)。每个任务工作区`.artifacts/mijie1109/tXX/`保留工程、独立代码、独立AI模拟用户、原失败/修复复验和SHA，未将临时身份/业务库提交Git。

## 生产状态与执行条件

- 用户最新更正生产地址为166.111.53.150，取代先前111.14.140.103。SSH22可到认证，严格主机密钥检查未报错；历史maxon、现有config地址对应ldd及thu-lab-jun别名对应jun均认证失败。只读解码现有config得到两用户名，未改配置、未见默认私钥；可用认证/连接配置或密钥路径待答。未执行远程命令、push、迁移、备份、timer变更或部署。匿名4173健康/首页200、首页资源0.16.0，80拒绝；现网进程、真实数据、调度及代码提交未核实。
- Repo AGENTS记录的`/home/maxon/workspace/AI_Broker`、`ai-broker.service`、4173及Linux Node路径是历史配置，不可当本次确认；取得连接后先只读检查，不猜用户名或改服务运行时。
- 外部真实源连通/捕获体重放与受控HTTPS/缓存事件分别记录。T05四家无成功正文、来源访问限制、人工AA旧归档等未验证项沿各review保留；当前隔离候选采集关闭、历史公开缓存不等于生产实时成功。没有真实订单不制造成功案例/付款/完成声明。

## 备份、兼容与回退准备

连接可用后的操作顺序沿AGENTS和原部署约定；以下是待执行方案，不是执行记录：

1. 只读确认真实代码目录/工作区修改、服务与timer、实际数据/附件/上传/SMTP路径、JSON与SQLite/WAL/SHM的写者及部署权限。记录现网版本和各原实体数量，不输出敏感值。
2. 完成隔离版本/构建/相关验证并绑定提交；在私有目标建立带时间戳可恢复备份。协调已有内容采集timer与业务写者，停止写入后按现有一致性方案备份JSON、SQLite及所需WAL/SHM、私有附件和配置；不得热拷贝不一致的库/WAL组合、不得把备份放src/dist/公开仓库。
3. 发布仅代码/既有静态构建；不复制本机data、临时候选库、身份、上传、邮件配置。现有运行时/鉴权/安全Cookie/验证/授权/支付前置不变。社区七集合缺失读空/新写惰性增加、旧实体/未知字段保留的合成旧JSON探针7项已过；不冒真实旧SQLite/生产升级或旧binary回退已测。post references/journey postIds旧请求指纹及JSON顺序已实际测试，无删库重建需求；完整限制见[兼容记录](../../architecture/legacy-data-compatibility.md)。
4. 新代码稳定前保持唯一写者；启动原服务、恢复原采集timer。只读核对健康、package版本、主要页面/旧深链接、真实实体ID/数量、静态SHA、任务/社区当前权限与来源状态。任何未执行项继续标未核验。
5. 若回退，停止相关写者后恢复配套代码/静态资源及原配置，**保留运行期间新增的用户、任务、消息、订单、公开内容、通知readAt与审计**，不用历史整库覆盖当前业务。旧版本可能不展示新可选引用字段，但数据应保留；如需再处理字段先隔离验证，不能为回退清空业务。恢复服务/timer并复核。

当前未执行生产备份或回退，因此没有伪造备份路径/成功日志；实际连接可用后补充对应记录与线上只读验收。

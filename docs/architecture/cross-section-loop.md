# 三板块衔接：探索事实

2026-11-11，T12基线71f5c2d /0.17.10。总范围已批准，本节是Explore输入，不代表实现或验收通过。

- 已有任务journey v2将article/model/industry/application ID与私人goal/deliverables/budgetNote、意向服务者分开；publicJourneyRefs仅投影资料ID。固定字段顺序参与旧任务请求指纹，新扩展不可重排旧字段或把实时核验提前到成功幂等恢复之前。
- 资讯详情可带来源进入任务稿，应用详页仅有taskTemplate时提供任务稿，模型也可进入任务；这些路径未接社区问题稿。社区帖当前仅文字/图/主题，没有结构化跨板块引用；公开讨论不应变为私人journey的直接序列化容器。
- 任务来源展示会查询当前公共名称，404裁剪旧入口，暂时错误保可靠名并标未核验。新引用可复用这个原则，但不能把groupId、provider ownerId、来源sourceId等当实际内容主键。
- 当前任务没有服务端私有稿字段；新任务固定matching，closed详情仍公开，是历史招募而非撤回/成交。归档模型详情也仍可读。新引用要保这两种状态，并保守拒显式private/draft/withdrawn等非公共记录，不扩私聊/合同/通知/简历类型。
- provider仅本人明确published才公开，完整toPublicProvider还核非demo/未停用owner；旧journey的意向字段只核published，内存探针证实边界不一致。作者users.id不能当provider profile.id，发帖不自动成为服务者。
- 现publicCases只核完整授权/运营记录/公开provider，没有订单/合同/完成绑定，0orders也能发布。它是授权展示材料，不是平台成交证明；外部应用作者材料、普通社区经验和授权项目材料须清楚区分，不补种“成功单”。
- 新的当前来源名称/链接应由服务端解析，储存有限kind/id，不存私人备注或可信URL/旧正文快照。帖子正文应独立于无关内容目录读取故障，引用失败显示自身状态。

## 榜单观察已实测

原T12未决观察已在一次性夹具与真实浏览器60秒周期确认：只将全局revision7→8及newsRefresh.lastCompletedAt/全局generatedAt更新，ranking boards SHA始终3fc9ce4d86614bf3047422d998765d6b487ba085d6baf5f4d419e51e6724c021，页面从无提示变为“数据源已有更新”。无pageerror，未真实采集/业务写入；browser/server finally关闭、工具exit0。证据在工作区t12/ranking-explore-1794344454362/result.json与实际已view截图。需要榜单专属语义信号，不改评测数据、尺度或来源排序。

后端逐项ID/调用链及7模块SHA内存探针详工作区t12/explore-backend.md、backend-probe-result.json。未读取真实运行库/SMTP/生产数据，未新增生产连接。

# 国产模型事件补充验收

2026-11-12。基线0824525。仅按用户最新要求补充国产代表节点，不部署。结论：本子任务工程、独立代码及独立用户覆盖通过。

## 新增记录与日期依据

| 日期 | 事件 | 官方来源与边界 |
| --- | --- | --- |
| 2023-04-07 | 通义千问开启企业邀请测试 | [阿里云2023-04-11官方通知](https://startup.aliyun.com/city/sh/notice/1645704943035387906.html)回顾4月7日邀测；非全面公测或权重开放日期 |
| 2024-05-15 | 豆包大模型家族正式对外发布 | [火山引擎2024-07官方回顾](https://docs.volcengine.com/docs/information-dynamics/doubao-foundation-model-daily-tokens-usage-exceeds-500-billion-volcano-engine?lang=zh)确认5月15日；不是豆包应用首次上线 |
| 2025-06-11 | Seedance1.0视频生成模型技术报告公开 | [Seed官方记录](https://seed.bytedance.com/zh/blog/tech-report-of-seedance-1-0-is-now-publicly-available)；不声称这是首次评测出现、品牌创立或后续版本发布日期 |
| 2025-07-11 | Kimi K2发布并开放模型权重 | [官方研究目录](https://www.kimi.com/blog/)给日期；[模型公告](https://www.kimi.com/en/blog/kimi-k2)支持Base/Instruct权重与初版无视觉；非Kimi产品首次上线 |

不把发布方效果宣传变成独立评测结论。已有DeepSeek-R1等12事件及14原来源JSON逐项保留，新增后16事件/18源（16历史、2原RSS）。没有扩展RSS自动发现规则或声称覆盖全部国产模型。

## 文件清单

- config/ai-timeline.json：四条事件、四个白名单每日核对来源；豆包源显式titleText。
- src/pages/learn-experience.js：仅Qwen/Kimi新节点复用已有家族标识。豆包/Seedance保留文字，不造假logo。
- server/content/timeline.mjs：官方豆包页面title为空；仅显式配置且完整标题出现在去脚本/样式后的正文时允许标题回退，其他无标题源仍拒绝。既有日期/编辑/撤回/合并逻辑不改。
- tests/content/timeline.test.mjs：针对title缺失、无配置/错误/空白标题、仅脚本命中及恢复的有意义回归。
- 文档：本子任务spec/plan/review/handoff、project/spec与docs/architecture/ai-timeline.md。

## 实际验证与审查

构建通过，15项定向与475项现有回归全通过，0失败/跳过。四官方页实际HTTP200，原响应经原collector隔离回放均ready；首轮豆包因空title失败已保留，未伪造成功。原HTML/URL/SHA及每轮结果在工作区.artifacts/mijie1109/domestic-timeline-20261112中，未写生产或私有业务。

工程真实浏览器1440/390分别点击四个新事件，日期/说明/URL正确，关闭后焦点与横向位置保留；全部可见/屏外卡片的真实尺寸未重叠，页面无水平溢出，原ChatGPT/DeepSeek和上市估值点继续可读。13项操作/几何检查、无pageerror，desktop/mobile截图已实际查看。

独立代码完整Review通过，4项源码/config/tests绑定清单SHA c91c65c1d369fa13da94c7ea0d7134ed53c47f4dae95f35e1c2849c7f3773e2d。独立11项相关测试和更严格title回退夹具通过，核对原12事件/14来源不变。该角色的豆包web工具未读取成功，采用已绑定原HTML证据，不冒新的实时采集。其夹具首轮错误保留，修夹具后通过，未改产品迎合测试。

独立用户只用真实访客UI，四新节点在桌面与390均分别打开/关闭，日期性质与版本区别清楚；刷新后原文标题可见，原ChatGPT/DeepSeek及两类估值点可读。6图均实际view，覆盖内无阻断；未核外部事实、物理触屏面积或整站所有功能，自动滚入可视区不当精确位置断言。自有浏览器已关闭。

最终7202预览HTTP核对：164源/构建/响应字节一致，163源码与前版完全一致；公开16事件含4个唯一新ID、4个来源校验记录。code-review.md、user-review.md、integrity.json、browser-result.json及regression.log为相应证据。用户及代码结论各自按角色覆盖，不代替生产验收。

## 边界与状态

保留原导航、其他页面、历史事件/估值、权限与业务/API契约/数据库/依赖；原SVG status-only未暂存。仅本地预览，所有定时采集关闭；真实捕获/回放不声称生产日周期已运行。旧其他数据缺口不随本次新增关闭。当前无未解决的本子任务阻断；来源是固定已纳入记录，未来网页变化按原规则失败回退。

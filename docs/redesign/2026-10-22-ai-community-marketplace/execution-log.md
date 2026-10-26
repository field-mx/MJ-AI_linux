# 改版执行记录 — 2026-10-22

批准依据：用户明确要求“开始按照方案一步步执行，更新网站”，含已修改01规范新增场景性能/价格/性价比排行。此前“仅计划”状态由本次指令解除；现有视觉与私有数据权限保留。用户确认无 AA 密钥，先使用标明来源和日期的公开快照。

备份：`/home/maxon/workspace/.runtime/ai-broker-backups/20261022-redesign-before/application.tar.gz`。其中原 src/dist/server/scripts/data 可作为本轮前基线。保留所有已有未提交修复，不执行 reset/clean，不提交或公开私有数据。

工作区：顺序执行于用户指定目录。生产在验证期间继续使用原 dist 与旧进程；通过后受控切换。独立只读审查使用 requesting-code-review 技能；没有分派并行实现任务。

## 实施结果

| 任务 | 已实施内容与证据 |
|---|---|
| T00 | 备份、健康基线、三个原 Node 回归、八项 UI 回归；临时 DATA_PATH/CONTENT_DATA_PATH 与 PORT0 测试隔离。基线存在登录色彩过渡时序问题，过渡限定为 transform 后稳定通过。 |
| T01 | task-category、business-store、content-store；旧 expert→project，qa 独立，幂等迁移 dry-run 5 条，无未知类别。并发业务快照合并、重复写不丢其他消息、内容锁/revision/原子发布回退均有测试。 |
| T02 | 公开资讯/模型/榜单/行业/任务 DTO，与 me 任务/订单、发布/关闭招募分离；游客不能读取 bootstrap/订单。私有业务 JSON 损坏时公开内容仍200。 |
| T03 | 默认公开资讯、双主入口、站内路由与 URL 条件恢复、登录取消/恢复、消息订单辅助入口、固定三浮卡片。异步旧响应不覆盖新页面。 |
| T04 | 资讯列表/详情、类别行业筛选、原文出处和日期、六类平台编辑应用示例与任务模板。行业示例不宣称未经测量的提效百分比。 |
| T05 | 国模/全球、八类应用场景、性能/评测成本/性价比选项；商品式模型能力/使用方式/预算筛选；2—4项对比和分享链接；未知价格与缺评测诚实空态。 |
| T06 | 接单/发单市场、左分类右推荐、下方任务流、独立详情、本人任务管理；关闭只停止新建会话，保留历史合作。 |
| T07 | 来源转草稿、按账号本机保存/7天有效、编辑/移除来源、校验与幂等提交；来源预填保留手写文字。 |
| T08 | 原普通/端到端聊天、附件、报价、演示订单、个人资料桥接；订单状态/身份/分页；收藏任务/资讯/模型，兼容旧键；qa显示正确分类。 |
| T09 | 公开 API/RSS 真正接入并发布独立内容缓存；来源审批、2次尝试/12秒/5MB限制、拒绝重定向、失败保留缓存、干运行与锁测试。定时配置准备完成，未安装启用。 |
| T10 | Node 域/内容/接口/生产候选测试、14项新浏览器旅程、8项旧UI、图片/文件/控制面板回归；BiDi实测375/768/1024/1440内容视口。独立审查发现的问题已复现并修复。 |
| T11 | 运维与回滚文档、最终候选构建、备份与源目录完整性检查；实际发布结果见本文后续上线记录。 |

文件职责与原计划路径对应：`server/content/normalize.mjs` 集中提供 OpenRouter/HF/RSS 适配器；`ingestion.mjs` 编排；`config/ranking-public-snapshot.json` 为获批人工榜单；`tests/content` 对应原计划 ingestion/storage 相关用例。官方 RSS 使用仅支持当前受信 RSS item/title/link/pubDate 的有限解析器，拒绝 DTD/ENTITY；不是通用 XML/Atom 解析器。本轮没有增加 npm 依赖。

## 真实来源与范围

首次接入成功：468个 OpenRouter 模型版本与468份 API 报价；24条国内外机构仓库动态 + 8条官方RSS标题索引；AA人工公开快照8条，精确保留配置。模型详情共476个记录（含8个独立评测配置），不得将评测配置和目录同名型号强行合并。

原始发布日期、同步时间分别保存。公开快照不是完整/实时榜单；当前独立场景、前端、后端、科研、绘图评测没有数据时显示暂无数据。订阅月费和单张绘图报价未接可靠来源；APP无包；发帖评论后置。部署不等于已启用日常采集调度。交付称“真实资讯/报价缓存 + 获批人工榜单快照版”，不宣称全部实时数据里程碑完成。

## 审查与修复证据

- 来源预填覆盖手写草稿、分享对比移除错误、慢私有页面覆盖后续导航：三项浏览器测试先失败后通过。
- 关闭招募与慢接单请求竞态：原响应201，修复后409；接单/邀请在读完body后按最新业务快照校验并创建。
- 重复写业务对象丢并发消息：原丢失one记录，修复后one/two均保留。
- 公共内容意外依赖私有JSON：损坏临时业务JSON时原500，修复后三类公共内容接口200。
- 完整qa合作旅程校验双角色报价/建单/付款/交付/验收和关闭后历史会话；非法NaN金额原200，修复后400。
- 独立审查提出资讯/订单筛选入口缺失和qa文案，均已补齐；不以API存在替代可用页面。

## 验证命令

当前 Node：`/home/maxon/workspace/.runtime/node-v24.21.0-linux-x64/bin/node`。本环境普通沙箱限制派生进程/监听，因此 Node测试使用 `--test-isolation=none`，网络/浏览器与监听测试在经自动审核的提升环境执行。

```text
node --test --test-isolation=none tests/domain/*.test.mjs tests/frontend/*.test.mjs tests/content/*.test.mjs tests/api/*.test.mjs
NODE_BINARY=<node完整路径> python3 scripts/test-redesign-ui.py
NODE_BINARY=<node完整路径> python3 scripts/test-ui-regressions.py
node scripts/test-image-chat.mjs
node scripts/test-file-chat.mjs
node scripts/test-server-control.mjs
BUILD_DIR=<项目>/dist-staging node scripts/build.mjs
git diff --check
```

生产验证使用 --production + STATIC_ROOT 指向候选目录，并使用独立内容/业务副本；不拿静态 preview 代替全栈检查。所有原始敏感JSON、密钥、附件和备份均不进入src/dist。上线前现有业务JSON与本轮备份完全一致（8users/5tasks/3rooms/17messages/0orders）。

## 实际上线结果

2026-10-22 18:22（Asia/Shanghai）已发布0.10.0。原 systemd 用户服务 ai-broker.service 受控停止/启动；健康检查200，production模式。旧dist保存在私有备份目录 `dist-before-rollout`；另有上线前业务原字节备份与类别迁移备份。

最终验证：23项Node测试通过（退出0，含生产候选）；14项改版浏览器测试通过；8项旧UI回归通过；三个原Node回归脚本通过。最后并行浏览器测试曾因Firefox BiDi默认端口共用而失败，已为每个驱动指定独立websocket端口，重跑14项全部通过；不将测试环境故障算作产品通过。

迁移：仅5条任务补category，schemaVersion=2。上线后业务JSON与“上线前JSON + 以上字段”的预期逐项完全相等：8用户、5任务、3会话、17消息、0订单。未改实体ID、密钥、附件或内容正文。

线上只读API检查：health/news/models/rankings/tasks均200；news32/model476/task5；排名dataMode=manual且8条；游客bootstrap/me-orders均401。当前未启用自动定时刷新，调度样例与手动更新步骤见deployment.md。

线上浏览器核查已通过：真实375/768/1024/1440视口首页，以及1440任务市场/模型筛选/榜单共7张截图；全部可游客浏览、三浮卡片存在、无横向溢出。证据在 [screenshots/live-check.json](screenshots/live-check.json)。手工查看375首页与1440任务市场截图，保留紫色主题，模块与卡片位置符合本轮逻辑改版。生产服务 ActiveState=active/SubState=running。源码与dist所有文件逐项哈希一致。

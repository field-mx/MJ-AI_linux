# 部署、内容更新与回滚

当前架构：原生 ES modules + Node HTTP 单服务。`src` 为源码，`dist` 为运行静态文件；用户、会话、订单继续使用独立业务 JSON。内容采集仅写 `data/content-store.json`，不进入静态目录。

## 当前来源与数据边界

2026-10-22 已实际接通并导入：OpenRouter 官方目录 468 个版本/报价；Hugging Face 的 Qwen、deepseek-ai、meta-llama、mistralai 机构仓库各 6 条元数据动态；Hugging Face 官方资讯 RSS 8 条标题索引，共 32 条资讯/动态。原始发布时间与同步时间分别保存。RSS 原文不整篇转载，中文提示是平台编辑解读。

榜单按用户选择使用 Artificial Analysis 公开页面的 8 条节选：综合指标、原榜名次、相同评测的每任务成本；保留具体推理配置和采集时间。它不是完整榜单或实时 API；不将同名 API 型号强行与该配置合并。价格/性价比只在这份同口径快照里排序。场景、前端、后端、科研、绘图没有对应的独立评测时显示暂无数据。

订阅月费、按张绘图报价、开源许可缺少核实数据时不造报价；开放权重不等于已验证开源许可。APP 尚无下载包，下载入口明确显示暂未上线。发帖/评论、真实支付、原生 APP 不在首版。

当前为“真实资讯与报价缓存 + 用户批准的人工榜单快照”版本，不宣称所有维度/场景均有实时评测。每日刷新配置已准备，未安装启用定时任务。

## 手动更新公开内容

当前机器 Node 为 `/home/maxon/workspace/.runtime/node-v24.21.0-linux-x64/bin/node`。在项目目录运行（若网络经过环境代理，使用 `NODE_USE_ENV_PROXY=1`）：

```bash
node scripts/ingest-content.mjs --dry-run --output /绝对路径/data/content-store.json
node scripts/ingest-content.mjs --output /绝对路径/data/content-store.json
node scripts/ingest-content.mjs --source hf-blog --output /绝对路径/data/content-store.json
```

仅处理 `config/content-sources.json` 中已批准来源；重定向拒绝、12秒超时、最多2次尝试、5MB响应上限。空数据和失败保留原内容并标记过期/不可用；内容发布使用锁、revision 检查和原子替换，上版保存在 `.previous`。多个进程并发发布时后到的旧 revision 会失败，应重新采集重试。

人工榜单位于 `config/ranking-public-snapshot.json`，必须人工核对来源页与日期后更新；重新运行采集命令不会伪造快照日期。自动榜单 API 尚无密钥。准备好的 systemd unit 在 `deploy/`，需要运维决定启用；本轮未安装用户级定时服务。

## 发布步骤

1. 业务数据备份在 `/home/maxon/workspace/.runtime/ai-broker-backups/20261022-redesign-before/`，包含原始应用与业务数据。不要将备份放进 src/dist 或上传公开仓库。
2. 使用 `BUILD_DIR=/home/maxon/workspace/AI_Broker/dist-staging node scripts/build.mjs` 构建；检查全部模块语法。
3. `node --test tests/domain/*.test.mjs tests/frontend/*.test.mjs tests/content/*.test.mjs tests/api/*.test.mjs`；Firefox 新旧 UI 回归；图片、文件和服务控制回归。
4. 类别迁移先 dry-run，确认只将 legacy expert 映射 project、quick 保持 quick，不改任何实体 ID。实际迁移必须先停止业务服务；执行时另写600权限的业务备份。
5. 停止 `ai-broker.service`，迁移类别，将旧 dist 移至私有备份目录 `dist-before-rollout`、候选目录换为 dist，然后启动服务。服务仍由原 systemd 用户服务管理，端口4173。
6. 检查健康、公开资讯/模型/任务返回200，游客私有接口401；运行 `scripts/check-live-redesign.py` 作只读截图与视口验证。重启后内存登录会话失效，需要重新登录。

## 回滚

保留当前运行期间新增的账号、消息、订单和附件。停止业务服务，恢复备份中的 src/server/scripts/package 配套代码和旧 dist（可先解到私有临时目录核对）；**不要直接把历史整库盖回当前 store**。旧版本仍识别保留的 lane 字段，新增 category 可留存。内容缓存可从 `.previous` 恢复，独立于业务数据。重新启动后核查健康、原始实体 ID、消息与订单数。

若另行启用过采集定时器，回滚前先停止该定时器。上线实际结果与验证证据见 execution-log.md 和 screenshots/live-check.json。

## 后续更新：0.10.1

2026-10-22用户要求榜单持续同步后，已新增并启用独立 `ai-broker-rankings.timer`（每5分钟）；新增多来源与图表。此前“未启用调度”仅描述0.10.0上线时状态；当前详情见 [新记录](../2026-10-22-ranking-sources.md)。资讯/报价每日任务仍为配置样例。

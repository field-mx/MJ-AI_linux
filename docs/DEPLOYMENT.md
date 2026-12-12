# 部署与运行

当前生产迁移入口：[0.17.36 快照与恢复步骤](handoff/production-restore-0.17.36.md)。应用为 Node.js HTTP 服务和原生前端，业务数据、合同交易库、内容缓存与静态构建相互独立。

## 首次部署

推荐 Node.js 24 LTS，最低 Node.js 24.0；交易模块依赖内置 `node:sqlite`。选择持久目录保存运行数据：

```bash
npm run setup
npm run build
npm start
```

默认监听 `4173`，生产模式读取 `dist/`。`npm run preview` 只适合静态页面检查，不能代替真实后端。

初始化脚本仅创建不存在的文件；已有数据库、缓存不会被覆盖。首次内容更新参见[内容来源文档](CONTENT_SOURCES.md)。

## 运行配置

| 配置 | 默认值／用途 |
|---|---|
| `PORT` | HTTP 端口，默认 `4173` |
| `DATA_PATH` | 业务库绝对路径，默认 `data/store.json` |
| `CONTENT_DATA_PATH` | 内容缓存路径，默认业务库同目录的 `content-store.json` |
| `STATIC_ROOT` | 生产模式自定义静态目录，默认 `dist/` |
| `COOKIE_SECURE` | 设为 `1` 后使用 Secure Cookie；应通过 HTTPS 访问 |
| `PUBLIC_SITE_URL` | HTTPS 反向代理后的可信站点 Origin，例如 `https://mijie.example.com`；用于交易写操作同源校验 |
| `NEWS_REFRESH_ENABLED` | 设为 `0` 关闭应用内资讯自动调度，主要用于隔离测试；不影响手动刷新 |
| `IMAGE_RETENTION_DAYS` | 图片高清版保留天数，默认 7 |
| `FILE_MAX_BYTES` | 单文件上限，默认 200 MiB |
| `FILE_LARGE_THRESHOLD_BYTES` | 大文件分界，默认 50 MiB |
| `FILE_SMALL_RETENTION_DAYS` | 普通文件保留天数，默认 7 |
| `FILE_LARGE_RETENTION_DAYS` | 大文件保留天数，默认 3 |
| `APP_IOS_URL`、`APP_ANDROID_URL` | 可选 HTTPS 下载地址；未配置时不伪造下载入口 |

程序直接读取进程环境，不会自动加载 `.env` 文件。使用 Shell、服务管理器或 Node 的环境文件参数传入配置。自定义 `DATA_PATH` 时，附件、头像、邮件配置等随业务库放在同一数据目录中；`npm run setup` 也遵循这两个数据路径环境变量。

Linux 示例：

```bash
PORT=4173 DATA_PATH=/srv/mijie/data/store.json \
CONTENT_DATA_PATH=/srv/mijie/data/content-store.json npm run setup

PORT=4173 DATA_PATH=/srv/mijie/data/store.json \
CONTENT_DATA_PATH=/srv/mijie/data/content-store.json npm start
```

HTTPS 由反向代理提供，应用服务可只在受控网络中暴露。私密聊天依赖浏览器 Web Crypto，需要 localhost 或 HTTPS；普通 HTTP 公网访问不能等同于安全上下文。

## 邮箱验证码

在业务库所在目录创建不进入版本管理的 `mail-config.json`：

```json
{
  "host": "smtp.example.com",
  "port": 465,
  "user": "mailer@example.com",
  "pass": "REPLACE_LOCALLY",
  "from": "mailer@example.com"
}
```

使用实际服务商支持的 TLS SMTP 参数，本机配置权限建议设为 `0600`。不要把真实授权码写入 README、源码或 Git。未配置 SMTP 时，真实邮箱注册的验证码发送不可用。演示账号由服务启动逻辑创建，不代表真实注册或邮箱验证成功；运营接口拒绝演示运营身份。

## 内容任务

`deploy/` 提供 systemd 用户任务样例。它们包含原部署机的绝对路径；复制前将 `WorkingDirectory`、Node 路径、缓存路径及可选环境文件位置改为部署机实际值。

- `ai-broker-rankings.service`／`.timer`：北京时间每 5 分钟检查自动排名来源。当前生产机的榜单采集通过直连访问已配置来源。换主机前应实测各来源连通性。
- 生产应用内每 60 秒采集四个中文 RSS 来源，并处理对应原报道图片；支持页面手动刷新。检查不保证原站每分钟产生新内容。
- `ai-broker-content.service`／`.timer`：其他资讯与目录更新样例，是否启用由部署环境决定，避免重复调度。
- 浏览器每 60 秒检查榜单缓存 revision，有新数据时提示重新加载。

AA 公开页面采集与人工快照分别管理：公开页面只覆盖默认展示模型和可提取指标，人工快照不自动更新。网络失败显示旧缓存和来源状态，不清空已有榜单。资讯和榜单采集共享内容任务锁，防止并发覆盖。

## 更新与回滚

1. 记录当前提交与版本，备份当前应用代码、构建和运行数据。
2. 在独立目录构建、测试候选版本；不要在运行中的 `dist/` 内执行清理构建。
3. 暂停内容更新任务，等待进行中的写入结束。
4. 短暂停止应用，再完整备份数据目录，包括 `trades.sqlite`、可能存在的 `trades.sqlite-wal`／`trades.sqlite-shm` 与 `trade-evidence/`。替换本次代码与完整构建，保留业务库、交易库、私有资料、附件、头像和 SMTP 配置；不可仅复制运行中的 SQLite 主文件而丢弃 WAL。
5. 重启后检查 `/api/health`、资讯图片、榜单来源、登录及任务页面，再恢复定时器。
6. 失败时恢复旧代码和构建；不要用旧数据备份覆盖上线期间新增的真实消息、任务、合同、附件或资金事实。

当前会话保存在内存中，重启后用户需重新登录。账号、任务和聊天采用 JSON 文件，交易采用单实例 SQLite；不应直接扩展为多个进程同时写同一业务文件，或将 SQLite 放在网络共享目录供多主机写入。多主机前应设计中心事务数据库和迁移方案。

## 运维边界

- 本机 `/server-control` 和关闭接口限制本机访问；它们与用户门户不同。
- `npm run reset-demo` 会清除其目标库的会话、消息、订单与附件，只能用于可丢弃的本地环境；不要在生产执行。
- 任务类别迁移脚本要求显式绝对输入路径与备份目录，操作前停止应用。
- 合同可创建、改版、双方确认、上传资料和申请协调；支付显示待开通，旧模拟付款已禁用。正式交付、验收、退款与结算受真实资金状态约束，当前没有机构适配器或可开启的模拟支付开关，详见 [交易运行说明](TRANSACTIONS.md)。
- 私密聊天密钥保存在当前浏览器，清理浏览器或更换设备会影响读取旧密文；尚无跨设备密钥备份服务。

本次 Git 整理停止跟踪运行数据，未改写历史。早期提交曾包含业务库，应将历史也视为可能含旧身份及消息的资料，勿把删除当前文件理解为历史清除。

### 应用资料的五分钟任务

使用 `deploy/ai-broker-practices.service`、`deploy/ai-broker-practices.timer` 用户单元，每个北京时间整五分钟执行。安装单元前核对 `WorkingDirectory`、Node 路径和 `CONTENT_DATA_PATH` 与站点实际环境一致；安装后运行 `systemctl --user daemon-reload`、`systemctl --user enable --now ai-broker-practices.timer`，用 `systemctl --user start ai-broker-practices.service` 首次收录。通过 `systemctl --user list-timers ai-broker-practices.timer` 和该服务的 journal 核对运行；日志有各来源扫描和收录数，非全部来源仍可使用上次有效缓存。

隔离检查可运行 `node scripts/refresh-ai-practices.mjs --output /tmp/practice-check/content-store.json --seed-only`。去掉 `--seed-only` 可测实际检索，`--dry-run` 只看结果，不写缓存。回退时停用新增 timer 并按常规回退代码和构建；独立的公开资料缓存与原内容缓存、账号和其它业务数据无需互相覆盖。

## 社区编辑部和每日早读

社区编辑帖保存在现有业务库中，以便和其他帖子共用讨论与举报处理。确认运行服务的 `DATA_PATH` 后，通过该项目目录运行 `node scripts/publish-community-editorial.mjs --seed` 归档首批内容；重复执行不改动已发布或审核隐藏的帖子。发布须由网站进程通过同 UID 的私有套接字处理，避免另起进程覆盖现场业务数据；不要用开发库替换业务库。需要关闭这条入口时设置 `COMMUNITY_EDITORIAL_JOBS_ENABLED=0` 后重启网站。线上网络端口不接收编辑任务。

安装 `deploy/ai-broker-community-editorial.service` 与 `deploy/ai-broker-community-editorial.timer` 用户单元，核对 `DATA_PATH` 与 Node 路径，执行 `systemctl --user daemon-reload`、`systemctl --user enable --now ai-broker-community-editorial.timer`。北京时间每天 09:10 检查一次；停机漏掉的检查不补跑。可事先尝试 `node scripts/publish-community-editorial.mjs --dry-run`，这不会改库；受控触发后查看 该服务 journal。每个北京时间日期至多一篇，来源不够或数据读取异常时跳过。

### AI 资本动态

生产使用 `deploy/ai-broker-capital.{service,timer}` 用户单元。安装后执行 `systemctl --user daemon-reload`、`systemctl --user enable --now ai-broker-capital.timer`、`systemctl --user start ai-broker-capital.service`，然后通过 `systemctl --user list-timers ai-broker-capital.timer` 和 `journalctl --user -u ai-broker-capital.service` 核验。官方提交 API 检查按北京时间每整点，失败退避最长六小时。调试时可运行 `node scripts/refresh-learn-capital.mjs --dry-run --output /tmp/mijie-capital-check.json`。服务沿用 `CONTENT_DATA_PATH` 目录，写入专用的 `*.capital.json` 和上版备份；不会改写主内容缓存或业务库。可通过 `SEC_EDGAR_USER_AGENT` 指定生产站点标识与已知联系邮箱，未配置时使用站点 URL。

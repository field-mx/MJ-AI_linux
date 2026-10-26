# 部署与运行

适用于当前 0.12.0。应用为 Node.js HTTP 服务和原生前端，业务数据、内容缓存与静态构建相互独立。

## 首次部署

推荐 Node.js 24 LTS，最低 Node.js 20.11。选择持久目录保存运行数据：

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

- `ai-broker-rankings.service`／`.timer`：每五分钟检查自动排名来源。
- `ai-broker-content.service`／`.timer`：资讯与目录更新样例，是否启用由部署环境决定。
- 浏览器每 60 秒检查榜单缓存 revision，有新数据时提示重新加载。

AA 使用人工公开快照，不因安装定时器而自动变成实时 API。网络失败显示旧缓存和来源状态，不清空已有榜单。

## 更新与回滚

1. 记录当前提交与版本，备份当前应用代码、构建和运行数据。
2. 在独立目录构建、测试候选版本；不要在运行中的 `dist/` 内执行清理构建。
3. 暂停内容更新任务，等待进行中的写入结束。
4. 短暂停止应用，替换本次代码与完整构建，保留业务库、附件、头像和 SMTP 配置。
5. 重启后检查 `/api/health`、资讯图片、榜单来源、登录及任务页面，再恢复定时器。
6. 失败时恢复旧代码和构建；不要用旧业务备份覆盖上线期间新增的真实消息或任务。

当前会话保存在内存中，重启后用户需重新登录。JSON 文件存储适合当前单机实现，不应直接扩展为多个进程同时写同一业务文件。

## 运维边界

- 本机 `/server-control` 和关闭接口限制本机访问；它们与用户门户不同。
- `npm run reset-demo` 会清除其目标库的会话、消息、订单与附件，只能用于可丢弃的本地环境；不要在生产执行。
- 任务类别迁移脚本要求显式绝对输入路径与备份目录，操作前停止应用。
- 当前没有真实支付及资金托管渠道；订单演示状态不代表实际收款。
- 私密聊天密钥保存在当前浏览器，清理浏览器或更换设备会影响读取旧密文；尚无跨设备密钥备份服务。

本次 Git 整理停止跟踪运行数据，未改写历史。早期提交曾包含业务库，应将历史也视为可能含旧身份及消息的资料，勿把删除当前文件理解为历史清除。

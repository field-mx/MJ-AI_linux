# 觅解 AI 生产快照与迁移

- 快照日期：2026-11-28（北京时间）
- 生产构建：`0.17.36-afd7e98f7ec0`，正式域名 `https://mijie.work`，应用端口 `4173`。
- Git 保存对应源码、配置、测试和可生成的服务定义。生产数据、归档缓存、附件、登录凭据和网关密钥另走加密传输。

## 在干净 Linux 主机复现

确保使用 Node.js 24 LTS（生产为 24.21.0，服务和构建依赖内置 `node:sqlite`），以及带用户会话的 systemd。项目没有 npm 第三方依赖。仅拉取备份分支可避免下载不相关历史：

```bash
git clone --single-branch --depth 1 --branch backup/production-2026-11-28 https://github.com/field-mx/MJ-AI_linux.git
cd MJ-AI_linux
npm run build
node -p "require('./dist/build-manifest.json').buildId"
npm run test:redesign
```

应得到 `0.17.36-afd7e98f7ec0`。生成的 `dist/` 不必从旧主机复制。生产源码与构建不依赖私有数据库。

## 迁移现有数据

1. 选定新主机的业务目录和公开内容目录。正式切换前先暂停原主机的排名、实践、社区早读和资本动态 timers，等正在运行的任务结束，再停止网站；窗口内旧站不应继续写入。
2. 用受保护的备份与传输方式复制业务目录和公开内容目录；同一路径只复制一次。业务目录要包含 `store.json`、`trades.sqlite` 及存在的 WAL/SHM 文件、`trade-evidence/`、`uploads/`、`avatars/`、`community-media/`、邮件配置和验证状态；公开内容目录包含 `content-store.json`、其 `*.capital.json` 与 `*.practices.json` 等缓存和 `news-media/`。不要复制 `.community-jobs/publish.sock` 或仍在使用的临时锁；新应用会重新创建运行时 socket。校验复制后的文件摘要及所有者，切换前避免两个实例同时写入。
3. 通过私密渠道重新配置 SMTP、排名任务可选环境文件、Cloudflare 凭据和源站配置，核对路径、权限及出口连通性。历史会话需重新登录；端到端加密聊天的密钥保存在原浏览器，服务器迁移不会为新客户端恢复它。
4. 下方命令将配置写到一个新目录，供审阅和安装。把示例的绝对路径替换成目标路径；如需排名任务环境文件，另外传 `--rankings-env /ABS/PATH/rankings.env`。HTTPS 入口使用 `--origin`；仅本地验收时可省略它。
 
```bash
stage_parent=$(mktemp -d)
node deploy/render-user-units.mjs --output "$stage_parent/units" \
  --data-path /ABS/PATH/mijie-data/store.json \
  --content-path /ABS/PATH/mijie-data/content-store.json \
  --origin https://mijie.work
systemd-analyze --user verify "$stage_parent"/units/*.{service,timer}
install -d "$HOME/.config/systemd/user"
install -m 0644 "$stage_parent"/units/* "$HOME/.config/systemd/user/"
systemctl --user daemon-reload
systemctl --user enable --now ai-broker.service
curl -fsS http://127.0.0.1:4173/api/health
systemctl --user enable --now ai-broker-{rankings,practices,community-editorial,capital}.timer
systemctl --user list-timers --all 'ai-broker*'
```

四项定时器分别为榜单每整点、实践每五分钟、社区早读 09:10、资本动态每整点，均按北京时间。生产端旧的通用内容 timer 未启用，避免重复写入。为让首次启动以及系统重启后的用户服务工作，按运维策略配置该用户的登录会话或 systemd lingering。

没有旧数据的全新站点，先导出与生成单元一致的 `DATA_PATH` / `CONTENT_DATA_PATH`（绝对路径），执行 `npm run setup`，再执行 `npm run ingest:content -- --rankings --output "$CONTENT_DATA_PATH"` 与 `node scripts/refresh-ai-practices.mjs --seed-only`。若目标主机尚未接通在线榜单，可先用 `npm run ingest:content -- --source aa-public-snapshot --output "$CONTENT_DATA_PATH"` 装载仓库内自带的历史节选，页面会标为人工快照；迁移现有站时优先保留上次有效的生产公开缓存。公开社区服务启动后，才可运行 `node scripts/publish-community-editorial.mjs --seed`。全新站和迁移真实数据是两条路径；绝不要用示例文件覆盖旧数据。

## 切换流量、验证和回退

参考 [域名与反向代理配置](../../deploy/mijie.work/README.md) 与 [Cloudflare 接入说明](../../deploy/mijie.work/cloudflare/README.md)，调整目标网关和路径。应用监听所有接口，须用主机防火墙限制直接访问应用端口，仅通过可信网关开放。原机的 Cloudflare Tunnel 代理到本机网关 4180；在新主机重新确认对应入口。先验证 HTTPS 与 Secure Cookie，再切流量。切换后核对 `/build-manifest.json`、榜单、资讯、社区原图和评论、地图上的资本动态，并核查定时任务的首次结果。若回退，恢复指向旧实例前须先停止新实例并处理其切换后新增的数据，不能用旧库覆盖新增账号、消息或合同。

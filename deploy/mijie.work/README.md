# mijie.work 域名部署

**当前状态（2026-11-12）：正式域名已通过 Cloudflare Tunnel 接入，HTTPS和安全Cookie已启用。运行配置、验证与恢复材料见 [Cloudflare生产部署](cloudflare/README.md)。下方保留最初HTTP/Certbot方案及排查记录。**

2026-11-11 实际状态：`mijie.work` 与 `www.mijie.work` 的 A 记录均为 `166.111.53.150`。Nginx HTTP 代理已安装，本机通过域名访问健康接口、页面和静态资源正常。应用为 0.16.4。

**公网访问尚未验收，HTTPS 未启用。** Let's Encrypt 的 HTTP-01（80）和 TLS-ALPN-01（443）验证均连接超时。本机 UFW 未启用、IPv4/IPv6 INPUT 策略为 ACCEPT。需由上游网关／校园网络管理方检查入站 TCP 80、443。仅修改 DNS 或本机权限不能证明公网可达。

当前生效配置是 `http.conf` 和 `proxy.conf`；`https.conf`、应用环境 drop-in 尚未安装。没有安装自签名生产证书，也未启用仅 HTTPS Cookie。Certbot 已安装，timer 为 active，但尚无成功签发的域名证书，因此**当前不存在可自动续期的域名证书**。Lego 的 443 尝试失败，没有成为续期方案。

## 2026-11-12：Cloudflare接入

隔离测试验证网络可行后，已完成账号授权、NS切换、正式命名隧道、网关和安全Cookie接入。临时探针已停止，正式服务已启用自启动。配置、验证与接续步骤见 [Cloudflare生产部署](cloudflare/README.md)。此方式无需等待校园网开放入站 80、443，也不要求访客使用校园 VPN。

## 当前代理

- `/etc/nginx/sites-available/mijie.work` 与同名 enabled 链接。
- `/etc/nginx/snippets/mijie-proxy.conf`，上游 `127.0.0.1:4173`。
- 覆盖转发头，保留流式响应，允许现有附件大小与长连接。
- 屏蔽本机服务器控制、隐藏文件与异常反斜杠路径。后端同时拒绝经过代理的本机控制请求。
- 保留原 Nginx 默认站点和原 4173 入口。

## 开放公网端口后完成 HTTPS

先从**服务器所在网络以外**访问 `http://mijie.work/api/health` 和 www，确认实际到达觅解 AI。HTTP-01 必须从公网访问 80，TLS-ALPN-01 必须从公网访问 443；参见 [Let's Encrypt 官方挑战说明](https://letsencrypt.org/docs/challenge-types/)。

由管理员执行，`CERT_CONTACT` 使用有效的运维联系邮箱；邮箱密码不参与证书申请：

```bash
read -r -p '证书联系邮箱: ' CERT_CONTACT
sudo certbot certonly --webroot -w /var/lib/mijie-acme \
  -d mijie.work -d www.mijie.work --agree-tos --non-interactive \
  --email "$CERT_CONTACT"
sudo python3 deploy/mijie.work/install.py --https
sudo certbot renew --dry-run
```

成功后，HTTP 和 HTTPS www 均跳转至 `https://mijie.work`，保留路径与查询参数；主域名代理到应用。安装器检查证书域名与剩余有效期，设置 `PUBLIC_SITE_URL=https://mijie.work`、`COOKIE_SECURE=1`，验证 Secure/HttpOnly Cookie，并安装续期后的 Nginx 校验与重载钩子。最后还须从外网验证主域名和 www 的证书、跳转、健康接口及真实浏览器访问，才可报告绑定完成。

`install.py --http` 用于初始接入；检测到已有 HTTPS 时保留它。两阶段共用部署锁，保存原配置、检查 Nginx 语法并重载。HTTPS 环境切换会暂停原本活跃的内容 timer、等待采集锁、短暂停服务并完整备份 data（含 SQLite WAL），核对数据哈希后再启动。失败恢复原代理与原应用环境，**不会用旧备份覆盖已发生的业务数据**。

## 验证和回滚记录

```bash
python3 scripts/test-domain-install.py
python3 scripts/test-domain-proxy.py
```

第二条需要本机 Nginx、OpenSSL、curl 及健康的 4173 上游，仅在独立端口启动临时 Nginx。临时测试证书只由测试 curl 显式信任，不安装到系统或生产站点。覆盖 HTTP/TLS 代理、管理入口隔离、反斜杠路径、ACME 文件和跳转参数。

本次 HTTP 配置备份：`/var/backups/mijie-domain-20261111-214448-http`。0.16.4 应用部署及一致性数据备份：`/home/maxon/workspace/.runtime/ai-broker-backups/domain-20261111-215650`。备份包含私有数据，仅保存在服务器受限目录，不提交 Git。保留线上数据，回滚只恢复代码／配置。

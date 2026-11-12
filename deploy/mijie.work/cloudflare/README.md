# mijie.work Cloudflare Tunnel 生产部署

2026-11-12 已接入正式域名 `https://mijie.work`。注册局名称服务器为 `felicity.ns.cloudflare.com`、`lauryn.ns.cloudflare.com`，Cloudflare 区域状态 Active。apex 和 www 均为代理 CNAME，指向命名隧道 `mijie-work-production`。无需访客连接校园 VPN。

访问路径：访客 HTTPS → Cloudflare 公网入口 → 服务器主动建立的加密隧道 → `127.0.0.1:4180` 私有 Nginx 网关 → `127.0.0.1:4173` Node 应用。HTTP 和 www 跳转至主域名并保留路径、查询参数。网关仅监听 loopback；既有 HTTP vhost 和 4173 调试入口保留，账号会话应使用正式 HTTPS。

## 运行状态与验证

- 官方 cloudflared 2026.10.7 位于 `/home/maxon/workspace/.runtime/cloudflared/cloudflared`，SHA-256 与官方 GitHub release asset digest 匹配。HTTP/2 隧道已连接4条边缘连接。
- 用户级 `mijie-cloudflared.service` 已 enable，maxon 的 linger 已开启；开机由用户 systemd 启动，异常退出自动重启。配置和凭据在 `/home/maxon/.cloudflared/`，目录700、文件600；无凭据进入 Git。
- 应用版本保持0.16.4。已设置 `PUBLIC_SITE_URL=https://mijie.work`、`COOKIE_SECURE=1`，实际验证 Secure/HttpOnly Cookie、主域名页面与健康接口、同源刷新校验、流式事件、管理接口和反斜杠路径隔离。
- 已验证 apex 与 www 的受信任 HTTPS；www 返回308至主域名。Cloudflare 管理公网边缘证书及续期，本机 Nginx 不申请或使用该域名的 Certbot 证书。
- 浏览器诊断通过1440px和390px（4倍CPU节流）连续点击18次、范围切换、搜索、历史、减少动态效果及动画API缺失检查，无页面脚本异常。最终检查沿用原8秒等待窗口，仅禁用测试机的系统代理，使用真实公网域名且未覆盖hosts；临时探针隧道已停止。
- 部分递归 DNS 的旧 A 记录缓存会晚于注册局切换过期，可能暂时访问旧IP。

## 配置与接续

`gateway.conf` 安装为 `/etc/nginx/sites-available/mijie-tunnel`，同名 enabled 链接。专用 `/etc/nginx/snippets/mijie-tunnel-proxy.conf` 由上级 proxy.conf 生成，只将转发协议改为 https。只信任loopback连接提供的 CF-Connecting-IP，再覆盖应用 X-Real-IP，避免全站访客共用代理IP限流；保持服务器控制和隐藏文件隔离。

`config.yml.example` 是脱敏模板，渲染UUID后存于 `/home/maxon/.cloudflared/mijie.yml`。运行服务只使用UUID凭据文件，不在命令参数中传递密钥。更新客户端时先核对官方发行摘要，保留旧可执行文件并验证重连。

管理员部署入口：

```bash
sudo python3 deploy/mijie.work/cloudflare/install.py --gateway
sudo python3 deploy/mijie.work/cloudflare/install.py --origin
```

网关阶段保存原配置并检查语法，健康检查失败自动恢复。origin阶段先验证受信任公网TLS，再取得共享部署锁、暂停原本活跃的采集timer、等待采集锁、停止应用并完整备份data（含SQLite WAL），核对哈希、安装HTTPS环境后启动并验证Cookie；失败恢复原环境，最后恢复原活跃timer。恢复代码与配置不会覆盖已经产生的业务数据。

上级 `../install.py --https` 是本机 Certbot 模式，与当前 Tunnel 部署方式不同。当前使用本目录的入口。运维健康探针使用明确的 Mijie-Deployment-Health 标识，避免 Cloudflare 的浏览器完整性检查拒绝 Python 默认标识；持续保持TLS证书校验。

## 检查与恢复材料

```bash
systemctl --user status mijie-cloudflared.service
curl --noproxy '*' --fail http://127.0.0.1:49281/ready
python3 scripts/test-cloudflare-gateway.py
python3 scripts/test-cloudflare-install.py
python3 scripts/test-domain-install.py
```

DNS变更前快照：`/home/maxon/workspace/.runtime/ai-broker-backups/tunnel-20261112-113005`。网关配置备份：`/var/backups/mijie-domain-20261112-113222-tunnel-gateway`。HTTPS环境和完整data备份：`/var/backups/mijie-domain-20261112-114305-tunnel-origin`。均留在服务器受限目录；其中原先活跃的榜单timer已恢复。旧IP的公网80/443不通，DNS回退旧IP会失去当前公网入口。

Cloudflare Free 的单次请求上传上限为100MB；原应用上限仍为200MiB，大于入口限额的请求会先被边缘拒绝，未在生产发送大文件测试写入。参见 [Cloudflare 413与上传限制](https://developers.cloudflare.com/support/troubleshooting/http-status-codes/4xx-client-error/error-413/)。

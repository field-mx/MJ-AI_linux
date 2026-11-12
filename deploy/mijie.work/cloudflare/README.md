# Cloudflare Tunnel 接入准备

2026-11-12：官方 cloudflared 2026.10.7 已下载到服务器 runtime，SHA-256 与 GitHub 官方 release asset digest 匹配。隔离测试页面已建立 HTTP/2 隧道，并通过公开的临时 HTTPS 地址取回随机校验值；测试隧道已停止。证明当前网络支持这条连接路径，**不表示正式网站已经公开**。

待用户完成：注册 Cloudflare、添加 mijie.work（Free）、核对并保留现有 DNS 记录，把阿里云注册域名的名称服务器改为 Cloudflare 分配的两个 NS，然后完成 cloudflared 官方浏览器授权。域名注册仍可留在阿里云。参考 [官方 DNS 接入步骤](https://developers.cloudflare.com/dns/zone-setups/full-setup/setup/)。

本目录是经本机验证的配置模板，尚未安装到正式服务。后续接续顺序：

1. 用用户授权生成的本机 cert.pem 创建命名隧道，保留凭据在 `/home/maxon/.cloudflared/`（目录700、文件600），不要打印凭据或提交Git。
2. 从现有 `../proxy.conf` 生成专用 `/etc/nginx/snippets/mijie-tunnel-proxy.conf`，唯一变更为 `proxy_set_header X-Forwarded-Proto https;`。安装 gateway.conf，经 nginx -t 后 reload。新入口只监听127.0.0.1:4180，保留现有HTTP站点。
3. 渲染 config.yml.example 的UUID；校验 ingress，只允许 apex、www 两个主机名，其他返回404。连接命名隧道并检查连接状态。
4. 将 Cloudflare 区域内 apex/www 的现有 A 记录备份后替换为隧道 DNS 路由。不能直接开启旧 A 记录的橙云来代替 Tunnel；旧IP的入站端口仍不可达。
5. 在已有部署锁、采集锁、完整data备份和回滚保护下设置 `PUBLIC_SITE_URL=https://mijie.work`、`COOKIE_SECURE=1`。复用 `../40-mijie-domain.conf`；**不要执行 `../install.py --https`**，该流程要求本机 Certbot 证书，属于另一种部署方式。Tunnel 的公网 TLS 在 Cloudflare 终止，本机回源仅走loopback。
6. 安装用户级 mijie-cloudflared.service 并 enable，确认用户 linger 已启用；验证服务自启动、外网受信任TLS、www跳转、页面及静态资源、Secure Cookie、同源刷新校验、SSE与附件上传的实际限制。关闭临时探针和测试进程。

网关只信任loopback连接中的CF-Connecting-IP，再覆盖应用的X-Real-IP，避免所有访客共用代理IP限流。它保留既有管理入口隔离和反斜杠防护。公网来源不能直接连接此网关。

`python3 scripts/test-cloudflare-gateway.py` 使用临时端口、隔离回源与Nginx验证IP、协议、跳转及管理入口隔离，无需生产数据。

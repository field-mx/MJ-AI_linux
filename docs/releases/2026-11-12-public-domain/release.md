# 2026-11-12：mijie.work 公网接入

域名已接入 Cloudflare Tunnel，访客通过 `https://mijie.work` 访问，无需校园VPN或校园网入站端口。www和HTTP重定向至主域名，保留路径及查询参数。用户级隧道服务已启用自启动、异常重启；用户linger开启，4条HTTP/2边缘连接健康。

应用版本保持0.16.4，已设置HTTPS公开Origin和Secure Cookie。安装过程完整备份data并核对哈希，保留SQLite WAL、账号、消息、附件、SMTP；失败仅恢复代码/配置，原先活跃的榜单timer已恢复。配置和备份路径见 [运行说明](../../../deploy/mijie.work/cloudflare/README.md)。

验证包括受信任TLS、正式页面与健康接口、Secure/HttpOnly Cookie、HTTP及www跳转、管理路径404和异常反斜杠400、同源刷新请求进入输入验证而跨站403（无采集写入）、SSE初始事件。桌面1440px及手机390px/4倍CPU通过18次连续导航、范围、搜索、历史、减少动态效果及动画API缺失检查。最终浏览器检查禁用本机系统代理，经正常DNS访问真实公网域名，使用原8秒就绪等待窗口；无页面脚本异常。隔离网关验证和4项部署回滚/前置保护检查通过。

部署健康探针使用明确的Mijie-Deployment-Health标识；Cloudflare会拒绝Python默认标识，TLS校验继续保持。Cloudflare账号授权凭据和运行凭据仅存于本机受限目录，未提交Git。

Cloudflare免费入口单请求上传上限100MB，应用原有200MiB配置保留；未对生产进行邮件、消息、订单、附件测试写入。部分递归DNS仍可能暂时缓存旧地址。公网边缘证书由Cloudflare管理续期，本机Certbot不负责此入口。

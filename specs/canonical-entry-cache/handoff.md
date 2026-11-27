# 域名入口与缓存修复交接（2026-11-13）

应用侧状态：已上线并通过验收。正式入口 https://mijie.work ，版本 0.17.15，构建指纹 `0.17.15-54db8fe52127`。应用于 2026-11-13 22:07:26 CST 切换，生产目录 `/home/maxon/workspace/AI_Broker`，用户服务 `ai-broker.service`。本轮未提交、推送 Git，未修改 DNS。

总体状态：本轮范围已完成。用户于 2026-11-13 22:30 CST 在 ldd 终端完成管理员安装，22:32 CST 真实请求补验通过。裸 IP80、IP4173、HTTP 主域名及 HTTP/HTTPS www 均已验证 308 跳转到正式入口，保留所测路径和查询参数。

## 已交付与实际验证

- 公网 HTTP IP `166.111.53.150:4173`、HTTP 主域名、HTTP/HTTPS www 均实际返回 308 到固定 HTTPS 主域名，所测路径及查询参数完整保留。HTTP www 另测 `/?view=info&q=AI%20cache&from=www`，其余入口测 `/api/public/config?originCheck=canonical&q=AI%20cache`。
- 正式 HTTPS HTML 与本机源站逐字节一致，SHA-256 `cff4f215ab99115ae93cbd851d143bbd5330c45a356580f4b63acf686b470343`；含新指纹，未再出现 Cloudflare 邮箱保护改写或解码脚本。
- HTML、JS/CSS 设置 private/no-store/no-transform；四个实际公网 JS/CSS 样本与 dist 字节相同，CF-Cache-Status 为 BYPASS，HTML 为 DYNAMIC。全部本地 ESM 依赖显式带构建指纹，并保留 import map；忽略 import map 的浏览器实际加载通过。
- 本轮完整 Node 测试 157/157 通过，构建通过。构建产物实际检查 96 个模块、269 条静态依赖及 16 个 HTML JS/CSS 入口；指纹随内容变化。
- 正式 HTTPS 新匿名浏览器上下文，桌面 1440 和手机 390：三主模块、折线/柱状双图、无限滚动 12→24 且旧卡保留、回到顶部、原图详情及返回通过。每端实际 95 个 JS 和 15 个 CSS 请求均使用最终指纹，无模块/页面/资源加载错误或重定向循环。
- 本机健康检查正常，伪造转发头的管理请求被拒绝，公网管理接口保持受保护。仅核验公开匿名链路，未执行登录后业务写入或支付。

## 保护与备份

停机一致性备份位于：

`/home/maxon/workspace/.runtime/ai-broker-backups/canonical-entry-20261113-220724`

备份 264 个运行数据文件、199471666 字节，包含业务 JSON、SQLite 及当时存在的 WAL/SHM、附件、图片和 SMTP；SQLite 一致性检查通过。发布仅替换核验过的 16 个源码/资料文件及完整 197 个 dist 文件，没有用候选数据覆盖生产。上线后业务 store、254 个媒体文件哈希及 SMTP 保留；447 个非目标基线文件无漂移，原有大量未提交修改得到保留。

原活跃 `ai-broker-rankings.timer` 在部署锁内暂停并恢复，原计划不变；核验时下次执行时间为 2026-11-14 00:00 CST。Cloudflare 隧道服务保持运行。

部署脚本及证据：`/home/maxon/workspace/.runtime/mijie-canonical-entry-s3uk8hmy/evidence/`。旧源码与旧完整构建分别在上述备份的 `source/`、`dist/`。如需回退，只回退代码与构建，不以旧业务备份覆盖上线后新增的数据。

## 系统 Nginx / 裸 IP 80（已完成）

应用首次交付时 maxon 的 sudo 认证限制使本步骤待完成。用户随后切回 ldd，在服务器终端自行执行安装器并完成认证。补验确认正式虚拟主机字节与已发布配置完全一致，SHA-256 `ddb92d44dad2d130a5010e83e64f2de7e0ff70d832139900d53ae5e12b2c6daf`，启用链接仍指向 `/etc/nginx/sites-available/mijie.work`，`nginx -t` 通过。系统配置备份为 `/var/backups/mijie-canonical-http-20261113-223038`。

经过隔离 Nginx 验证的安装脚本已部署到正式路径。已修复非 root 身份检查顺序，普通用户执行时获得明确管理员认证提示，不会先在 `/run/lock` 抛 PermissionError。正式安装器 SHA-256：`a8fa4b75f9dbbac8d3891440c89a7ce02d88df645f073ccd6e8df988b5ebadf9`。

用户已在服务器终端执行的命令（无需重复执行）：

```sh
sudo python3 /home/maxon/workspace/AI_Broker/deploy/mijie.work/install-canonical-http.py --apply
```

安装范围仅为本项目 HTTP 虚拟主机，安装器包含锁、备份、Nginx 校验和失败恢复。补验裸 IP80 根地址以及 `/api/public/config?originCheck=ip80-final&q=AI%20cache&next=%2F%3Fview%3Dinfo` 均 308 到固定 HTTPS 域名；另四个旧入口对同一路径也均保留路径和编码参数。ACME 缺失文件路径保持 404，未被强制跳转。正式站和本机健康正常，HTML 与原发布字节一致，两个 JS/CSS 样本仍 no-store/no-transform、CF BYPASS。应用 PID77365、隧道 PID3307774 及原定时任务保持 active，未重新发布应用或改动数据。

## 证据与审查

本机证据：`E:/Desktop/AI创业/.artifacts/mijie1109/canonical-entry-20261113-followup/`。主要文件为 application-deployment-status-1.json、live-verification.json、http-www-verification.json、unrelated-work-preservation.json、release-verification.json、code-review.md、browser-review/production-report.md 和 production-results.json。

独立代码审查与独立访客正式域名验收已通过应用侧范围；此前保留的 IP80 管理员步骤现已真实请求补验并通过独立定向复核，见 `admin-completion-verification.json`、`admin-completion-review.md` 和 `admin-completion-manifest.json`。没有重复宣称本次又跑了全部 157 项测试或完整双端浏览器流程。验收范围是本次服务器请求及此前 Windows 桌面/手机浏览器环境，不承诺覆盖所有运营商或立即清除每台设备已有缓存。当前 SSH 窗口保持打开，未擅自关闭。

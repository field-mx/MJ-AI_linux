# v0.43 应用案例搜索与站长控制台

## 使用搜索

在顶栏选择「应用案例」，或打开 `?view=works` 输入需求，例如「手写公式转LaTeX」。作品编号 `MJ:YYMM.NNNNN` 直达介绍页。搜索结果先列出站内案例，再列出 GitHub、Hugging Face Spaces、精选工具和可选网页搜索结果。可按来源切换，或把当前需求带到任务草稿，确认内容后再发布。

`GET /api/public/case-search?q=...&scope=all` 接受 `all`、`site`、`open_source`、`closed_source`。查询归一化后限 200 字。游客每 IP 每分钟 6 次，登录用户每账号每分钟 15 次。反向代理应覆盖 X-Real-IP，服务端只信任本机代理传入的地址。请勿提交密钥、个人资料或保密内容，查询会用于外部检索。

检索词默认由规则提取。启用模型后，长句可调用兼容 OpenAI 的 Chat Completions 接口，仅接收经过校验的关键词和检索偏好。模型超时、返回无效数据或额度耗尽时自动回退。每个外部来源独立处理超时和服务异常，响应的 `degradedSources` 标记缺失来源。检索计划与外部结果缓存 24 小时，上限 2,000 条。缓存命中不再调用模型，站内公开状态和体验资格按请求重新计算。

## 站长权限

在个人中心「管理后台」打开「站长控制台（数据 / API / 部署）」。仅允许固定主账号 `3200969770` 的正式管理员使用，按持久用户 ID 或邮箱的完整本地部分匹配，排除演示、停用和已删除账号。显示名、手机号和环境白名单均不授予权限，`ADMIN_OWNER_IDENTIFIERS` 不生效。界面依据会话中的 `canAccessAdminConsole` 渲染，服务端逐次校验身份。未登录访问接口返回 401，其他账号返回 403。写操作要求同源 JSON 请求。

- **网站使用情况** 汇总公开作品、社区、任务与订单。累计试用统计体验点击，热门案例先按试用次数，再按 Star 排序。检索统计按北京时间自然日计算。内存、磁盘和运行时间以刷新时为准。
- **API 与模型配置** 选择预设后核对 HTTPS 地址和模型名，填写密钥、勾选启用并设置每日额度（0 至 50,000）。「测试连通性」使用临时表单和固定示例，实际调用计入日额度。测试通过后点击「保存并立即生效」。密钥输入框留空保留原值，点击「清除密钥」后保存才清空。更换地址或搜索服务商需重新输入对应密钥。自定义模型地址须使用公开可访问的 HTTPS 域名和默认端口，支持公共 IPv4，不跟随重定向。
- **案例部署管理** 按标题、作品编号或作者查找，选择最多 10 个已发布作品，点击「保存部署方案」。手动选择优先，其余按 Star、互动数和发布时间补位。「恢复纯自动前 10」后也需保存。无运行包或可嵌入服务的作品可能占位但不能在线体验。EasyWrite 独立开放，不占上述名额。

## 运维

配置文件 `admin-runtime-config.json` 和缓存 `case-search-cache.sqlite` 位于 `DATA_PATH` 指定的业务文件所在目录。Linux 配置文件权限为 `0600`，应限制目录和备份的访问权限，禁止提交到版本库。后台保存的字段优先于环境变量，显式清除的密钥不会回退到环境值。修改配置文件由下一次请求热读取。

| 用途 | 可选环境变量 |
| --- | --- |
| 模型编译 | `SEARCH_LLM_ENABLED`、`SEARCH_LLM_PRESET`、`SEARCH_LLM_BASE_URL`、`SEARCH_LLM_MODEL`、`SEARCH_LLM_API_KEY`、`SEARCH_LLM_DAILY_LIMIT` |
| GitHub 只读检索 | `GITHUB_TOKEN` |
| 网页检索 | `WEB_SEARCH_PROVIDER`（`brave` 或 `tavily`）、`WEB_SEARCH_API_KEY` |

在 Node.js 24 下执行 `node --test tests/domain/case-search.test.mjs tests/api/v043*.test.mjs tests/frontend/v043*.test.mjs` 可离线验证搜索与控制台。

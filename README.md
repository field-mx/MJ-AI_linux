# 觅解 AI · 一站式 AI 资讯与需求解决平台

让用户走完「AI 能做什么 → 哪些 AI 好用 → 找谁帮我实现」的完整路径。

觅解 AI（项目目录 `AI_Broker`）结合 AI 资讯、模型榜单与需求协作，面向希望把 AI 用到实际工作中的用户。当前版本 **0.16.0**，网页版本发布于 **2026-10-29**；本次仓库与文档整理日期为 **2026-11-04**。

- [更新日志](CHANGELOG.md)
- [部署与运行](docs/DEPLOYMENT.md)
- [数据来源与内容更新](docs/CONTENT_SOURCES.md)
- [开发与验证](docs/DEVELOPMENT.md)
- [0.16.0 发布记录](docs/releases/0.16.0-transactions/release.md)
- [交易工作台与支付边界](docs/TRANSACTIONS.md)

![AI 榜单四图布局示例（0.12.0 截图，当前功能见下表）](docs/releases/0.12.0-leaderboard/leaderboard-global-ppt.png)

## 当前功能

| 板块 | 用户可以做什么 |
|---|---|
| **发现 AI** | 浏览「推荐」「AI资讯」，通过对应报道原图（本地缓存，不使用生成配图）、AI Logo 和通俗能力小标题理解新进展；接入量子位、少数派、InfoQ、宝玉公开订阅，筛选AI主题中文短摘要，每分钟采集并支持手动刷新；搜索、按行业筛选、阅读详情和核对来源；底部同时展示全球／国模厂商代表模型能力柱图 |
| **AI榜单** | 切换全球／国模和评测来源；查看综合四图、AA财会／战略／法律等专项排名，每点旁常显名称并自动避让、柱图带厂商Logo，每12小时更新；厂商固定配色，前三家公司各连一条模型线，点击重叠点查看模型；直接搜索选择2–4个模型内嵌对比，保留原始记录与 CSV |
| **模型库与对比** | 从榜单进入模型库，按能力、预算、使用方式与开放属性筛选，比较 2–4 个模型并查看依据 |
| **找人落地** | 通过顶部需求整理引导明确目标，浏览任务广场，按一级行业与二级快修／大任务／AI知识答疑联合筛选，每个行业和类型配有演示需求，可套用模板发布自己的真实需求，或联系真实发布者 |
| **协作与个人中心** | 邮箱注册登录、联系人与聊天；从任务会话拟定并双方确认单阶段合同，保留版本、私有项目资料及协调记录，交易中心管理合作；支付待开通 |

网站沿用白灰、石墨色与低饱和灰绿主题；桌面聊天采用左联系人、右会话布局，移动端支持返回联系人列表。交互包含悬停、键盘焦点、页面过渡与减弱动画偏好支持。

**当前能力边界：**「推荐」采用编辑优先级和发布时间排序，尚未实现按个人行为训练的推荐系统；任务广场展示本站实际发布的任务，未接入闲鱼等平台的任务库。当前未签约支付机构，交易合同可拟定和确认，支付入口显示待开通；旧演示订单仅供查看，模拟付款已停用。正式履约、退款与结算须在真实资金接入后启用；示例案例和对话有独立标识。当前启动逻辑会创建两个演示账号，不能把它们当作真实客户或正式运营账号。APP 下载仅在配置有效下载地址后提供，未配置时显示实际状态。

## 快速开始

推荐 **Node.js 24 LTS**；本项目使用 `import.meta.dirname`，当前交易模块使用内置 `node:sqlite`，最低请使用 Node.js **24.0**。应用使用 Node.js 内置模块和原生 JavaScript，当前没有 npm 运行依赖，无需执行 `npm install`。

```bash
git clone https://github.com/field-mx/--AI-Demo-Windows-20260728.git AI_Broker
cd AI_Broker
npm run setup
npm run dev
```

浏览器打开 `http://localhost:4173`。

`npm run setup` 只创建缺失的业务库和空内容缓存，**不会覆盖已有文件**。新副本不包含生产账号、任务、消息、图片附件或 SMTP 配置。公开资讯和榜单需另行初始化：

```bash
# 以下为 Linux / macOS Shell 示例；--output 要求绝对路径
npm run ingest:content -- --output "$PWD/data/content-store.json"
```

外部来源失败时保留已有缓存，并在返回报告中说明；AA 公开快照仍可独立导入：

```bash
npm run ingest:content -- --source aa-public-snapshot --output "$PWD/data/content-store.json"
```

当前版本启动时提供两个演示账号，仅用于本地体验及隔离测试：`publisher@mijie.demo`、`provider@mijie.demo`，密码均为 `Demo123456`。真实注册的验证码发送依赖本机 SMTP 配置，详见[部署文档](docs/DEPLOYMENT.md)。

## 构建与验证

```bash
npm run build
npm run test:redesign
npm start
```

`npm start` 从 `dist/` 提供页面；仅预览静态文件可使用 `npm run preview`，完整注册、资讯 API 和聊天需要运行后端。构建产物不提交 Git，部署时重新构建。

浏览器检查需 Python 3、Firefox 和 geckodriver，例如：

```bash
python3 scripts/test-portal-ui.py
python3 scripts/test-leaderboard-overview-ui.py
```

四图专项浏览器检查使用独立评测样本及已审核的 AA 配置，不需要联网采集。测试账号及写操作位于临时库，不使用生产业务库作为测试样本。完整命令与环境要求见[开发文档](docs/DEVELOPMENT.md)。

## 技术结构

```text
src/                         页面、组件、路由、样式和本地媒体
server.mjs                   HTTP 服务、账号、会话与聊天入口
server/
  routes/                    公开内容、任务、服务资料等 API
  domain/                    选型、比较、榜单及任务规则
  content/                   内容采集、清洗、图片呈现
  storage/                   JSON 持久化与内容快照发布
  security/                  权限策略模块
  trades/                    SQLite 合同、交易状态、私有资料与支付能力边界
config/                      来源配置、人工榜单快照、资讯媒体与只读示例
scripts/                     初始化、构建、采集、迁移、回归脚本
tests/                       自动测试及不含真实身份的业务样本
deploy/                      systemd 采集任务与定时器样例
design-system/               设计规则及参考拆解记录
docs/                        开发、部署、来源与版本文档
草图/                        榜单布局参考图
```

`data/` 保存运行期数据，`dist/` 保存构建结果，两者都不跟随本次提交同步。不要用其他环境的数据目录覆盖现网。账号、任务、聊天使用 JSON 文件；合同与交易记录使用独立 SQLite（WAL、FULL 同步），私有项目资料单独保存。当前为单实例，会话在内存中，服务重启需要重新登录。正式商业运营需要继续完善数据存储、支付与演示账号隔离等能力；交易备份须包含 SQLite、WAL 和私有资料，详见[交易运行说明](docs/TRANSACTIONS.md)。

## 内容与图像说明

资讯新增量子位、少数派、InfoQ、宝玉公开 RSS，保留 Hugging Face 官方博客及研发机构模型动态；报价目录接入 OpenRouter。中文推送按 AI 主题筛选，展示短摘要和应用看点，不宣称已自动翻译全部外文内容或获得全文转载权。

榜单提供 Epoch ECI、LiveBench、LiveCodeBench、Artificial Analysis 官网公开页面及独立人工快照。AA 公开页面仅覆盖原站默认展示记录与可提取的专项指标；19 条人工节选是归档备选，不冒充实时完整榜单。自动来源每日北京时间 00:00、12:00 检查，失败保留旧缓存并标注状态。各来源独立评分，不混合总分；缺失速度、成本或日期保持缺失。

资讯卡片只使用对应原报道或项目的图片，原图缓存在本站；没有可用原图的报道不进入图文列表，图片失败时显示明确状态，不使用生成图兜底。AI Logo 与报道配图分别管理。公开可访问及标注出处不等于取得再分发许可，未核实许可如实记录。第三方数据、图片与品牌标识保留各自权利和使用条件，详见[来源说明](docs/CONTENT_SOURCES.md)。

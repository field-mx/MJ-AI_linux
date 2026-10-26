# 觅解 AI · 一站式 AI 资讯与需求解决平台

让用户走完「AI 能做什么 → 哪些 AI 好用 → 找谁帮我实现」的完整路径。

觅解 AI（项目目录 `AI_Broker`）结合 AI 资讯、模型榜单与需求协作，面向希望把 AI 用到实际工作中的用户。当前版本 **0.12.0**，网页版本发布于 **2026-10-25**；本次仓库与文档整理日期为 **2026-10-26**。

- [更新日志](CHANGELOG.md)
- [部署与运行](docs/DEPLOYMENT.md)
- [数据来源与内容更新](docs/CONTENT_SOURCES.md)
- [开发与验证](docs/DEVELOPMENT.md)
- [0.12.0 发布记录](docs/releases/0.12.0-leaderboard/release.md)

![AI 榜单：关系图与智能、速度、成本排行](docs/releases/0.12.0-leaderboard/leaderboard-global-ppt.png)

## 当前功能

| 板块 | 用户可以做什么 |
|---|---|
| **发现 AI** | 浏览「推荐」「AI资讯」，通过图片、AI Logo 和通俗能力小标题理解新进展；搜索、按行业筛选、阅读详情和核对来源 |
| **AI榜单** | 切换全球／国模和评测来源；查看智能—成本关系、发布日期轨迹、智能、输出速度、单任务成本；展开高级指标、原始表格与 CSV |
| **模型库与对比** | 从榜单进入模型库，按能力、预算、使用方式与开放属性筛选，比较 2–4 个模型并查看依据 |
| **找人落地** | 通过顶部需求整理引导明确目标，浏览任务广场，按快修／大任务／AI知识答疑筛选，发布需求或联系发布者 |
| **协作与个人中心** | 邮箱注册登录、联系人与聊天、图片及文件传输、任务管理、报价与订单流程；服务资料由用户自愿公开 |

网站沿用白灰、石墨色与低饱和灰绿主题；桌面聊天采用左联系人、右会话布局，移动端支持返回联系人列表。交互包含悬停、键盘焦点、页面过渡与减弱动画偏好支持。

**当前能力边界：**「推荐」采用编辑优先级和发布时间排序，尚未实现按个人行为训练的推荐系统；任务广场展示本站实际发布的任务，未接入闲鱼等平台的任务库。订单中的付款、托管状态属于演示流程，未连接真实支付及资金托管；示例案例和对话有独立标识。当前启动逻辑会创建两个演示账号，不能把它们当作真实客户或正式运营账号。APP 下载仅在配置有效下载地址后提供，未配置时显示实际状态。

## 快速开始

推荐 **Node.js 24 LTS**；本项目使用 `import.meta.dirname`，最低请使用 Node.js **20.11**。应用使用 Node.js 内置模块和原生 JavaScript，当前没有 npm 运行依赖，无需执行 `npm install`。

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
config/                      来源配置、人工榜单快照、资讯媒体与只读示例
scripts/                     初始化、构建、采集、迁移、回归脚本
tests/                       自动测试及不含真实身份的业务样本
deploy/                      systemd 采集任务与定时器样例
design-system/               设计规则及参考拆解记录
docs/                        开发、部署、来源与版本文档
草图/                        榜单布局参考图
```

`data/` 保存运行期数据，`dist/` 保存构建结果，两者都不跟随本次提交同步。不要用其他环境的数据目录覆盖现网。当前存储为 JSON 文件、会话在内存中；服务重启需要重新登录。正式商业运营需要继续完善数据存储、支付与演示账号隔离等能力。

## 内容与图像说明

资讯接入 Hugging Face 官方博客及研发机构公开模型动态，报价目录接入 OpenRouter；榜单提供 Epoch ECI、LiveBench、LiveCodeBench 和 Artificial Analysis 公开快照。各来源独立评分，不混合总分；缺失速度、成本或日期保持缺失。

AA 当前是标明采集日期的 19 条人工公开节选，含 8 条国模及 18 条输出速度，**不是完整榜单或自动实时 API**。公开下载来源按定时器检查更新，更新成功与否取决于原站、网络和缓存状态。

资讯卡片使用有明确标识的本地编辑封面，详情保留已审核的项目原图与许可出处。AI Logo 与报道配图分开管理。第三方数据、图片与品牌标识保留各自权利和使用条件，详见[来源说明](docs/CONTENT_SOURCES.md)。

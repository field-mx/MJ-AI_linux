# 开发与验证

推荐 Node.js 24 LTS；使用 Node.js 内置测试器、原生前端、Python 标准库和 Firefox WebDriver。应用没有 npm 运行依赖。

## 全新工作副本

```bash
npm run setup
npm run build
npm run test:redesign
npm run dev
```

业务库和内容缓存不进入 Git。初始化创建空库，服务按当前启动逻辑准备演示账号；运行环境产生的账号、消息和附件不得作为共享测试样本。

## 代码测试

```bash
npm run test:redesign
```

包括业务规则、公共／私有接口隔离、任务与选型、来源采集、图片出处、图表与模型比较，以及交易合同、版本确认、资料授权、争议和资金状态守卫。业务样本来自 `tests/fixtures/business-store.json` 或测试自行构造的隔离数据，临时 API 服务使用独立随机端口。

先构建再运行，生产静态文件检查才能执行完整验证。测试输出中的跳过项目应单独确认，不能计为通过。

图片采集辅助工具另有 Python 标准库测试，不访问实际来源或生产数据：

```bash
python3 tests/content/test_news_image_collector.py
```

2026-11-04 仓库同步验证：独立源码副本构建 `dist/` 和 `dist-staging/`，133 项 Node 测试、6 项 Python 测试通过，Node 测试无跳过；初始化重复执行未覆盖已有文件。交易资金测试只使用临时库测试回执，不代表已接入真实支付机构。

## 浏览器验证

需要 Python 3、Firefox、geckodriver 在可执行路径中：

```bash
python3 scripts/test-ui-regressions.py
python3 scripts/test-portal-ui.py
python3 scripts/test-discover-ui.py
```

专项脚本可能继承门户用例，主入口与测试方法以文件为准。若 Node 不在 PATH，可显式传入：

```bash
NODE_BINARY=/absolute/path/to/node python3 scripts/test-portal-ui.py
```

榜单四图专项为独立构造的评测样本和配置中的已审核 AA 快照，不需要生产业务库或联网采集：

```bash
python3 scripts/test-leaderboard-overview-ui.py
```

`test-portal-ui.py` 从 `dist-staging/` 读取候选静态资源，运行前构建候选目录：

```bash
BUILD_DIR=dist-staging npm run build
python3 scripts/test-portal-ui.py
python3 scripts/test-leaderboard-overview-ui.py
```

浏览器用例会创建可丢弃数据与账号，检查实际填写、点击、消息发送、上传、刷新、发布和响应式布局。注册验证码用例在隔离浏览器中模拟相关响应，不发送真实验证邮件。不要用生产 `DATA_PATH` 覆盖这些测试的隔离路径。

## 附件与本机控制检查

```bash
npm run build
npm run test:image-chat
npm run test:file-chat
node scripts/test-server-control.mjs
```

脚本使用测试样本创建临时数据库，分别占用固定测试端口，请按顺序运行并避开其他测试服务。它们不对线上服务发送测试消息或文件。

旧 `scripts/test_demo.mjs` 依赖历史 Windows Chrome 环境，不属于当前通用回归入口。`scripts/test-server.mjs` 是独立测试服务启动入口，不应当作现网启动命令。

## 提交约定

提交源码、配置中的公开数据及设计和测试；不提交 `data/`、`dist/`、SMTP、上传文件、运行日志、候选包或回滚目录。源码修改需执行对应检查；版本行为变化时同步 `package.json`、入口资源版本及 `CHANGELOG.md`。

公开内容使用真实来源与日期；演示、测试、编辑配图和正式账号必须能区分。更新现网时遵循 [部署与回滚步骤](DEPLOYMENT.md)，不以候选测试完成代替线上核验。

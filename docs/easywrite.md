# EasyWrite 部署

工具入口为 `/tools/easywrite/`。用户也可从「AI 应用案例 → 科研辅助 → 理科 → AI App / 软件」打开。画板、PNG 和 LaTeX 在浏览器处理。试用规则允许识别时，点击「识别公式」或开启自动识别后，浏览器才下载约 129 MB 的模型和运行组件。

## 上传者与在线试用

- 管理员在「作品审核 → EasyWrite 试点」输入已确认的公开作者 ID。左栏展示该账号的公开昵称、头像、签名和主页入口。旧站方试点初始开放。新绑定后，公式识别关闭，直到上传者主动选择开放方式。
- 上传者登录后可选择完全开放、按账号限次或关闭识别。限次需登录并手动确认，模型就绪后授权并占用一次。限次期间已占用的次数按账号累计，修改上限或切换模式会保留这些次数。画板与 PNG 导出始终可用。
- 绑定后，每次识别前都需联网确认作者设置。旧站方试点在同页已加载模型、最后确认开放且浏览器断网时仍可识别。本站的试用设置约束本站入口，公开模型或独立本地副本可在站外运行。规则、计次和已保存的私有源包密文随数据目录保留，应在部署快照之外将 `easywrite.sqlite` 和 `work-private-source/` 单独纳入运维备份。授权请求只提交请求 ID、当前账号标识和是否自动发起。

## 资产与许可证

- 固定发布版本为 `pix2text-bea257e-ort-1.22.0`。`src/tools/easywrite/model-assets.js` 记录所有可公开文件的路径、字节数及 SHA-256。部署目录中的 `model`、`ort`、`notices` 子目录应与清单一致。
- `model/` 使用 BreezeDeus 发布的 Pix2Text-MFR ONNX 文件。模型卡标注 MIT，部署包保留模型卡与项目许可证。[固定权重和词表](https://huggingface.co/breezedeus/pix2text-mfr/tree/bea257edb2653f2ae413b084f2ac0e8299d08df0) [Pix2Text 许可证](https://github.com/breezedeus/Pix2Text/blob/f52e671247c14a29aa59b44e99849e00aee984cd/LICENSE)
- `ort/` 使用 ONNX Runtime Web 1.22.0 官方发行包 `dist/` 下的三个文件。部署包含 Microsoft MIT 许可证及第三方通知。[npm 发行包](https://registry.npmjs.org/onnxruntime-web/-/onnxruntime-web-1.22.0.tgz) [固定版本源树](https://github.com/microsoft/onnxruntime/tree/f217402897f40ebba457e2421bc0a4702771968e)

## 发布与核验

1. 在主站发布前，把已核验的只读资产目录预置到 `/opt/mijie/tool-assets/easywrite/pix2text-bea257e-ort-1.22.0`。`ai-broker.service` 用户需要读取权限。可用 `EASYWRITE_ASSET_DIR` 指定等效目录。
2. 运行 `node scripts/verify-easywrite-assets.mjs <资产目录>` 核对十项资产的字节数与 SHA-256，再运行标准 `npm run build` 和 `npm run test:redesign`。测试环境可在 `npm run setup` 后用同一环境变量启动 `npm run dev`。
3. 用主站标准部署流程发布。在正式 HTTPS 页面从案例卡进入工具，载入示例，确认 PNG 可导出且未请求模型，再点「识别公式」。浏览器应从同源版本路径取得模型，`/tools/easywrite/assets/pix2text-bea257e-ort-1.22.0/ort/ort-wasm-simd-threaded.wasm` 的 `Content-Type` 应为 `application/wasm`。

资产 URL 由版本固定并采用长期 HTTP 缓存。切换模型文件或运行组件时，更新清单和版本路径，并在重启前验证新目录。保留旧版目录可供回滚。

识别面向单行数学公式。识别结果可编辑，变量与相近符号仍可能混淆。识别需要支持模块 Worker、WebAssembly SIMD、OffscreenCanvas 和 BigInt64Array 的浏览器。剪贴板功能使用 HTTPS 和浏览器权限，PNG 下载可直接使用。

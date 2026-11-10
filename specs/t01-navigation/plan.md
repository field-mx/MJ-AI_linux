# T01 实现计划

日期：2026-11-10。状态：方案自检完成，按总 Plan 推进，未要求单独人工审批。实现前建立本计划。

1. `src/modules/router.js`：增加 learn/community 公共入口、默认 learn、独立导航归属；所有旧 view/参数保持不变。
2. 新增 `src/modules/section-navigation.js`、`src/pages/learn.js`、`community.js`：复用 link/h，二级入口由可访问链接组成；静态认知说明、三入口解释和诚实阶段状态。
3. `src/modules/redesign.js`：注册新增页、一级导航改三项、品牌/退出/私有登录回落使用新首页；shell 根据归属显示二级导航/当前位置，保留原搜索/历史/草稿机制。
4. 新增 `src/styles/sections.css` 并由 index 引入：沿用颜色变量，响应式、焦点、标题换行、间距；不重画资讯/榜单/任务模块。
5. `scripts/build.mjs`：用 relative/sep/isAbsolute 校验目标在项目内且首段以 dist 开头；执行递归清理前检查真实路径不经链接越界。为拒绝越界和非 dist 路径增加针对性安全验证。
6. `package.json`、`src/index.html`、`CHANGELOG.md`：候选行为版本 0.17.0，明确未发布；补充导航/旧链接/私有路由保护的自动检查，不改写历史验证结论。
7. 在隔离数据与端口构建、smoke、相关测试，必要时执行原回归；sandbox spawn 限制按工具审批执行，不把 EPERM 当产品缺陷。
8. 候选就绪后向独立用户 Agent 只给目标、网址、测试身份与标准；记录实际操作、问题、修复与复验。重要任务另做代码 Review；两种审查不互相代替。

验证阶段补充的兼容修复：`server.mjs` 静态文件边界同样改用 relative/isAbsolute/sep；`.gitattributes` 对注册原图目录设置 -text，将发生 autocrlf 转换的素材按 Git 原对象恢复并核对原声明 SHA-256。API/素材完整性原测试必须重新通过，不放宽断言。

## 自检

- 不变更真实数据、支付、SMTP、运营身份或第三方运行依赖。
- 阶段页面仅说明当前能力，不用假数据/死按钮伪装后续功能。
- 公共入口无需读取私有业务库；新说明无外部请求依赖。
- 主要风险：全局导航影响旧模块高亮、手机固定导航遮挡、登录返回/退出回落、构建路径与子进程环境差异；通过对应测试和浏览器目标逐一验证。

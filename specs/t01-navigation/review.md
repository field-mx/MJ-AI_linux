# T01 审查与验证

日期：2026-11-10（Asia/Shanghai）。候选版本 0.17.0，基于 fd9e7ad。状态：工程、独立代码 Review、独立用户浏览器验收及范围内问题复验均通过，T01 候选通过。未发布生产。

## 本次实际工程验证

- 首次构建复现硬编码 `/dist` 的 Windows 校验失败；修复后复现 fs.cpSync 在当前环境失败，以普通目录遍历/逐文件复制验证通过后替换。只在校验过的项目内 dist 构建，不升级 Node。
- 首轮回归 138 项，134 通过、4 失败：静态文件路径不兼容 Windows、注册 SVG 的 autocrlf 改变原始字节。保留失败基线、修复原因，不修改原素材 SHA 声明或放宽断言。
- 修复后 `npm.cmd run build` 退出 0；`npm.cmd run test:redesign` 138/138 通过，0 跳过。
- `python tests/content/test_news_image_collector.py`：6/6 通过，退出 0。
- 最后导航 ARIA/布局调整后重构建成功；导航/构建安全 5/5 通过。
- 工程 Chromium 检查：新首页、应用、认知现在→榜单真实点击正常；1440、1024、390 宽度检查未横向溢出。纠正桌面导航继承旧侧栏网格导致的文字拥挤；最终截图已视检。此记录不代替独立用户验收。
- 证据位于工作区 `.artifacts/mijie1109/t01/`：build.log、regression.log、focused.log、python-tests.log、baseline-build.log、baseline-tests.log、engineering-desktop.png、engineering-tablet.png、engineering-mobile.png。

## 独立代码 Review

- Reviewer：独立 `t01_code_review` Agent，完整 T01 为单位，只读。
- 核对：Spec、全量 diff、新增文件、旧链接/登录回落、导航归属、静态路径、构建删除边界、非预期变更和验证范围。
- 结论：未发现必须修正问题；没有发现支付、权限或真实数据的非预期改动。
- Reviewer 实际执行导航/路径安全/旧前端定向测试 8/8，无跳过；`git diff --check` 通过。
- 结论不包含生产或独立用户操作验证。

## 独立用户验收

独立 `t01_user_acceptance` Agent 使用自己的干净 Chromium 上下文，仅收到目标、隔离候选地址、必要测试身份和验收标准，未提供产品源码、预设点击路径或实现者成功结论。实际结果如下。

实际结论：独立用户在1440/1024桌面和390/320手机视口下完成三入口、二级结构、榜单/资讯/任务发现、有效旧地址样例、品牌首页、历史/刷新/分享、登录恢复、退出、任务草稿和基础键盘目标。两处P2账户问题已修复并独立复验关闭。草稿首次离开疑点经聚焦补验确认为页面内确认框，两个选择及返回刷新均正确，用户更正原先原生提示推测。全部记录见 `.artifacts/mijie1109/t01/user/acceptance.md`、截图01–34。不是实体手机、全站读屏审计、全部历史地址或后续功能验收。

独立代码 Reviewer 对登录身份同步和手机账户名称的后续几行修复分别做了增量复核，均无新增重要问题；未要求重复整轮审查。

最终 source/dist 119 个静态文件逐字节一致，工程绑定见 `.artifacts/mijie1109/t01/engineering-manifest.json`。本副本 Git 作者未配置，已向用户询问，不伪造身份；稳定差异另存校验过的本地检查点，提交待配置后形成，不把未提交称为 Commit。

后续记录：用户提供作者名后，通过公开历史确认其唯一对应邮箱，仅配置本仓库。已从上述已验收检查点形成Commit `3e741e0559649ad753cc09e928d9f60005ef25bc`，脚本自动核对当时T02工作文件未变；未推送或上线。

## 发布与数据

仅本地候选。未连接 Linux 生产、未更换数据/SMTP、未推送 GitHub；未将工具包或测试数据加入产品依赖。

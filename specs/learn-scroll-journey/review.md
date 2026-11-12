# 验证与独立复核

2026-11-12。基线bc9a16d。产品范围仅learn连续阅读与左侧导航，未改数据/API/数据库、全站导航或其他页面。

## 实际验证

- 相关测试21/21通过：learn-scroll-journey、learn-three-eras、section-navigation、learn-valuations、company-atlas。npm run build成功，沿用既有7202服务，未安装/升级依赖。
- 隔离Chromium 1440/390：三章同页、43事件/46公司；首轮landscape仅一请求。桌面轴上普通纵轮推动页面而轴left不变；手机真实CDP touchStart/move/end手势连续经过三章；侧栏/URL同步且history长度、journey DOM身份保持。
- 左侧点击、旧section直达/刷新、详情标题ID和Escape回焦、离开图文详情后Back严格恢复原scrollY、reduced-motion即时定位、手机无横向溢出且左轨不盖正文、将来背景透明/CTA存在，均通过。未出现pageerror。
- 稳定闲置1秒全页RAF调用增量0；journey来源一条60000ms interval和一个IO；离开后这两项均0。不将采样宣称为整站零资源或长期性能基准。
- 初验发现全局scroll-padding叠加scrollIntoView的偏移，导致定位上一段；已改绝对scrollTo，双端定位/刷新/历史返回复验通过。保留失败日志。另一次脚本将返回位置硬编码为>1500不适用于实际正文位置，改为比较真实离开前scrollY后通过；该断言修正未改产品。

证据：工作区`.artifacts/mijie1109/learn-scroll-journey-20261112/`的tests.log、build.log、browser-result.json、verify.mjs及双端截图。

## 独立代码复核

atlas_code_review未参与实现。完整子任务复核通过，报告code-review.md与12项code-review-sha256.json已落证据目录；执行者已自动核对当前文件哈希全部一致。独立实际运行17测试、双端导航/深链接/历史返回/轴上纵轮、资源清理；当前段唯一调度可控时钟验证读取失败保留→恢复→撤回，并确认其他章节不请求、详情独立标题/回焦保留；离开时两项挂起请求实际abort。无未解决阻断。可控时钟不冒称真实等待60秒。

## 独立界面复核

atlas_user_review未参与实现。报告independent-user/report.md及evidence.json/截图已落证据目录，结论已测范围通过，无稳定可复现阻断。独立1440×1000与390×844实测同页三段、桌面轴上纵轮、手机轴上原生纵向手势、侧栏中间滚动轨迹、旧链接/刷新、CTA到guide/Back、43事件入口与代表性事件/估值/公司来源及回焦、无溢出、reduced-motion 0s；将来透明。独立手机完整路径中地图边缘曾停留并用一次wheel过渡，快滑后首tap未定位，停稳后单tap成功，均如实保留过程，不宣称任意地图触点都滚页面或首个过程帧已通过。执行者另在左轨空白位置完成全原生手机三段路径，未发现稳定复现问题。未测真实物理手机/其他浏览器，不将抽测冒称全站验收。

## 结论与版本绑定

Verify、独立代码及界面复核通过；无未解决确认阻断。产品/测试12项哈希与独立报告版本一致，git diff --check通过。提交范围18项仅产品/相关测试及必要文档，不含无关NVIDIA SVG。按用户既有授权提交并推送codex/mijie-local-ui-20261112，核对远端SHA后交付；不部署、不连接生产。

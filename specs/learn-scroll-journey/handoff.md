# 交接

2026-11-12。本子任务对应用户最新五项要求。AI是什么现在按过去→现在→将来作为同一个页面连续纵滚，默认从过去开始；左侧单一浅色圆角竖轨，深色滑块随阅读位置移动，支持点击平滑定位。将来直接白底文字和原跳转按钮，取消块背景。

旧section=past/present/future仍直达对应章节并可刷新，company/scope/panel参数保留。旧全局header/其他页面导航未调整；43事件、估值来源、46公司地图、三则精选与业务入口保留。纵轮不再在历史时间轴中转横轮，横向触屏/横轮/箭头仍可用。

pages/learn组合三个既有renderer，新增loadLearnJourney首轮去重landscape；新增learn-journey-controls通过IO只在章节变化更新滑块/URL，replaceState不增加阅读历史；原控制器新增可选局部挂载/门控调度/独立标题支持。一个60秒调度只更新当前章节，退出全部清理；无常驻RAF，减少动态效果禁用平滑过渡。初验scrollIntoView叠加全局scroll-padding偏移问题已改为绝对scrollTo并复验。

21相关测试、构建、1440/390原生纵轮/触屏/深链接/返回/详情焦点及资源实测通过。独立代码17测试及定向失败恢复、撤回和abort通过，12项SHA自动核对一致。独立界面结果和最终状态见review.md。证据：工作区`.artifacts/mijie1109/learn-scroll-journey-20261112/`。真实60秒重跑未执行，本轮恢复调度使用可控时钟，不冒称真实等待。

沿用http://127.0.0.1:7202，dist已重新构建，无需重启。无后端/API/配置/数据库/依赖变化；NVIDIA无关SVG不读、不改、不暂存。提交仅本轮文件。用户已授权GitHub同步，交付分支继续为codex/mijie-local-ui-20261112（保留与远端main分叉的两边历史，不强推、不合并生产部署改动）。提交SHA见Git记录；推送后的远端核对证据见github-sync.json。不部署、不连接生产、不涉及相邻副本或其他项目。

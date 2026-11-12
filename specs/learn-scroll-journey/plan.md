# 方案与自检

2026-11-12。按总Plan推进，未要求单独人工审批。

设计：沿用白#fff、浅绿#eef2ed、选中深绿#344f3d、墨色#294438、辅助灰绿#74836d。沿用站内字体，左侧单一浅色圆角竖轨、三个等高文字链接，深色滑块仅translateY过渡；正文为同一白底长页，无整屏切换/遮罩/视差。桌面左轨84px+间隔32px，手机44px+间隔10px，为内容预留空间。将来透明背景、正文和原跳转按钮直接留白展示。

自检：不引入动画库或每帧scroll状态，不用scroll-snap强制吸附长时间轴。通过章节观察器实现自然滚动，普通纵向滚轮交给浏览器；横向时间轴保留触屏横滑/横向滚轮/箭头。左侧点击采用原生平滑滚动，reduced-motion时instant。默认过去与旧链接定位属于用户新连续顺序的实现，其他view路由不改。

1. learn-experience-data.js增加组合加载，复用已有单段loader并去重同轮landscape；pages/learn.js组合3个原renderer，章节有稳定ID和局部根，左侧nav单一滑块，不新增数据/虚构内容。
2. 新learn-journey-controls.js组装原单段控制器、IntersectionObserver和一个60秒调度；初始/旧链接定位，滚动仅replaceState，恢复历史位置，退出完整清理。原controls只加可选调度/可见性/纵滚选项和独立dialog标题ID，不改变其他单段使用契约。
3. redesign.js仅接入新learn挂载（带历史恢复标志）；section-navigation.js仅learn页面取消旧横排三项，其他view保留；router.js与learn默认段改过去。sections.css所有新增导航/长页/透明未来规则限制learn-journey。
4. 更新相关既有测试及必要连续加载/导航生命周期边界；构建。浏览器实测三段纵滚、侧栏、深链接/刷新/返回、原横轴/地图/详情/CTA、失败恢复、减少动态效果、无溢出，记录闲置RAF和刷新调度范围，不承诺零资源占用。
5. 集中独立代码和界面复核，针对发现问题修复复查，绑定最终SHA、文档交接；只提交本轮文件，推送codex/mijie-local-ui-20261112并核对远端SHA，不部署。

最终状态：实现、Verify、独立代码与界面复核通过；结果及边界见review.md，运行与交接见handoff.md。

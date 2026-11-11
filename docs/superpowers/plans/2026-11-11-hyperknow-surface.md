# Hyperknow 视觉与动效优化 Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans to implement this plan task-by-task. Existing deployment and user authorization take priority over generic commit/approval defaults.

**Goal:** 将参考站实测的圆角层级、比例与短动效适配到觅解 AI，并验证后上线。

**Architecture:** 一个最后加载的专用 CSS 文件管理本次表面设计；沿用原有 View Transition helper，增加关闭动效的选项，路由决定何时播放。后端接口与数据模型不变。

**Tech Stack:** 原生 JavaScript/CSS，Node >=24.0.0，Playwright Chromium。

**Spec:** `docs/superpowers/specs/2026-11-11-hyperknow-surface-design.md`

## Global Constraints

- 不修改生产数据、鉴权或交易规则；不复制参考站品牌与素材。
- 保留 0.16.1 图标及原工作区改动；只在独立候选目录构建和测试。
- 不用 transition:all；不动画化布局；减少动态效果时直接可用。
- 只发布本次审查文件；不提交或推送未获要求的材料。

## Review Focus

- 同页筛选、历史恢复与快速导航不等待装饰性动画。
- 390px 设备搜索与底部导航不互相遮挡，所有内容可滚动到达。
- 无动画 API、减少动态效果、关闭动画选项仍恰好更新一次。
- 卡片内图片失败时仍有明确状态和详情入口。
- 原图及图表坐标不因视觉变化改变。

### Task 1: 容器与动效

**Files:** 新建 `src/styles/surface-motion.css`；修改 `src/modules/portal-interactions.js`、`src/modules/redesign.js`、`src/index.html`；测试 `tests/frontend/portal-navigation.test.mjs`。

- [x] 先加入关闭动画时即时更新的测试，运行并确认失败。
- [x] 实现 helper 选项与路由开关，加入圆角/留白/悬停/内容过渡及减少动态效果样式。
- [x] 候选构建并运行 Node 回归，实际浏览器核验响应式和交互。

### Task 2: 发布与证据

**Files:** `package.json`、`src/index.html`、`CHANGELOG.md`、`design-system/hyperknow/DESIGN.md`、`docs/releases/0.16.2-surface-motion/release.md`。

- [x] 记录拆解与映射、实际浏览器证据和代码审查结果。
- [x] 核对其他工程师改动；发布锁下暂停采集、备份、切换完整静态目录并重启。
- [x] 核验真实服务资源、公开页面与定时器恢复。

---
name: Mijie AI surface and motion
description: Gray-green surfaces and short motion adapted from an observed reference
colors:
  primary: "#40534b"
  surface: "#ffffff"
  background: "#fafbf9"
  on-surface: "#252925"
  muted: "#626a63"
  border: "#e1e7df"
typography:
  headline-lg:
    fontFamily: 'system-ui, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif'
    fontSize: 56px
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: -0.04em
  headline-mobile:
    fontFamily: 'system-ui, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif'
    fontSize: 36px
    fontWeight: 600
    lineHeight: 1.25
  body:
    fontFamily: 'system-ui, sans-serif'
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.6
rounded:
  control: 12px
  media: 16px
  card: 20px
  featured: 24px
  hero: 28px
spacing:
  base: 4px
  xs: 8px
  sm: 12px
  md: 16px
  lg: 24px
  xl: 32px
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.surface}"
    rounded: "{rounded.control}"
    height: 48px
  news-card:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.featured}"
    padding: 8px
  news-media:
    rounded: "{rounded.media}"
  hero:
    rounded: "{rounded.hero}"
    padding: 36px
---

## Overview

用户要求参考 Hyperknow 的动画、交互和几何美学优化觅解 AI。上述 tokens 是本站采用的规格，**不是参考站逐项原值**。测量日期 2026-11-11，公开页面 https://www.hyperknow.io/zh-cn/，Chromium 桌面 1440×1000、手机 390×844；本机证据目录 `/tmp/mijie-hyperknow-research/`。本站继续提供资讯、选型与协作，不引入参考站学习产品的内容或品牌。

## Colors

沿用本站灰绿 `primary`、石墨 `on-surface`，用接近白色的 `background` 区分白色容器。参考页确实以白色/浅灰面和低对比边线组织内容；蓝色插画、品牌颜色和素材不移植。

## Typography

参考页桌面首屏标题实测 70/70px、500 字重，手机 50/50px。本站包含密集资讯和工具，采用 40–56px 流体主标题、手机 36px；用系统无衬线统一中文标题和界面，保留原功能文案，不请求参考站字体文件。

## Layout

参考页主展示实测 1200×636px，功能缩略图 376×222px（约 1.69:1），三列排列；价格卡片约 423×500px。本站保持原三列重点资讯、响应式新闻网格及16:10媒体比例；不将价格卡片的纵横比用于新闻。8px 图片内衬与16px内容间距构成内外层级。小屏缩小容器圆角和留白，并保持底部导航与搜索。

## Elevation & Depth

参考站展示框采用白色外环、浅灰细边和浅层阴影，价格卡片几乎无阴影。本站主入口使用6px内衬感，列表仅浅阴影；可点击卡片悬停上移3px，图表不因装饰浮动而改变数据点位置。

## Shapes

参考站实测主展示外/内圆角24/18px，功能媒体20px，价格卡片16px，主按钮12px。本站按容器大小映射为28/24/20/16/12px，手机收为22/18/12px。头像、品牌标识保持原有形状。

## Components

- **入口与新闻卡片：** 保留现有链接、图文、来源、无图/加载失败状态及焦点。卡片内图片采用比外框小8px的圆角。
- **按钮：** 保留清晰文字和44px以上常用触控区域；参考站悬停时文字垂直位移，本站采用整按钮1px上移和按压缩放，避免重复文字影响可读性。
- **首屏进入：** 参考站 Web Animations 记录有8px位移、400ms时长和100ms阶梯延迟。本站采用380ms、40–60ms间隔，仅跨页面进入时出现；搜索筛选、历史恢复、自动资讯刷新直接更新，不重播。
- **页面过渡：** 0.16.3采用真实DOM上的160ms可取消淡入，内容渲染后立刻可操作；新导航取消旧动画。0.16.2的浏览器快照会在连续点击时丢失内容区命中，已移除该方式。无动画API时直接显示。
- **弹窗：** 220ms opacity/transform；关闭和键盘焦点沿用原生dialog行为。
- **证据边界：** 悬停动画由脚本驱动，采样未得到精确弹簧参数；不宣称其精确时长或曲线。没有证据支持整站所有分区都滚动淡入，本站未添加这种隐藏内容机制。

## Do's and Don'ts

- 保留本站原图、原来源、榜单数据坐标、旧深链接与用户数据。
- 只在鼠标精细指针下启用悬停上浮；键盘仍有独立焦点，触屏直接点击可达。
- 用opacity/transform表现进入；不使用transition:all或宽高/间距动画。
- 减少动态效果时不播放装饰动画，不隐藏内容；不能因为动画失败阻塞数据渲染。
- 参考站截图仅作本机研究证据，不作为本站配图；所有推断与实测分开说明。

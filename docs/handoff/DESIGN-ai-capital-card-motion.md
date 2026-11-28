---
name: 觅解 AI · 卡片动效与资本动态
description: 局部设计参考拆解。颜色、字族和圆角沿用站内 CSS；行情排版是设计建议。
colors:
  primary: "#292E2A"
  ink: "#252925"
  surface: "#FFFFFF"
  subtle: "#F2F3F1"
  line: "#D9DED9"
  muted: "#626A63"
typography:
  panel-title:
    fontFamily: 'system-ui, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif'
    fontSize: 20px
    fontWeight: 600
    lineHeight: 1.3
  quote-value:
    fontFamily: 'system-ui, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif'
    fontSize: 16px
    fontWeight: 600
    lineHeight: 1.4
  support:
    fontFamily: 'system-ui, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif'
    fontSize: 12px
    fontWeight: 400
    lineHeight: 1.5
rounded:
  control: 12px
  card: 20px
  feature: 24px
  full: 9999px
spacing:
  inset: 12px
  gap: 16px
components:
  capital-panel:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.panel-title}"
    rounded: "{rounded.card}"
    padding: "{spacing.gap}"
  active-section:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.surface}"
    typography: "{typography.support}"
    rounded: "{rounded.control}"
    height: 44px
  quote-entry:
    backgroundColor: "{colors.subtle}"
    textColor: "{colors.ink}"
    typography: "{typography.quote-value}"
    rounded: "{rounded.control}"
    padding: "{spacing.inset}"
  status:
    backgroundColor: "{colors.subtle}"
    textColor: "{colors.muted}"
    typography: "{typography.support}"
    rounded: "{rounded.full}"
  reader-dialog:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.card}"
---

## Overview

参考 [Apple 的缩放过渡](https://developer.apple.com/videos/play/wwdc2024/10145/) 保持触发元素与详情窗口的视觉连续性；参考 [iPhone 股市](https://support.apple.com/guide/iphone/check-stocks-iph1ac0b1bc/ios) 的“清单 → 点开看图”，以及 [TradingView 的个股概览](https://www.tradingview.com/symbols/NASDAQ-NVDA/) 把公司、代码和周期分层组织。[Nasdaq IPO 日历](https://www.nasdaq.com/market-activity/ipos?tab=filings) 提供另一种信息层级：先看发行阶段，再核对预计或实际日期。这里只借鉴布局和行为；颜色、比例和动画节奏以觅解为准。

## Colors

沿用站内明亮底色和中性色，边线采用 `line`。涨跌都带正负号；颜色只辅助识别。延迟、休市、缓存时间与暂无数据用文字说明。

## Typography

沿用站内系统字体栈。表内价格和百分比使用等宽数字；模块标题、行情和说明字号为首版建议，非参考网站的测量值。

## Layout

桌面把行情行和选中标的的主图并排排在一张卡内；手机按“行情行 → 选中图”排，首屏只显示代表样本。IPO 采用日期、公司、市场、阶段四项，来源和说明只在需要时展开。两类内容共用一个区域，行情为默认页签，地图位置和操作独立。

## Elevation & Depth

行情区通过边线和底色分组。详情仍使用原生 dialog 和站内遮罩。从触发元素的真实位置到详情窗口，用短变形传达它们是同一内容；返回沿原路径收起。几何信息丢失时轻淡入淡出。

## Shapes

圆点保持圆形；图文封面或文字卡片保留初始轮廓，展开为详情的圆角。站内现行控制、卡片和大容器圆角分别为 12、20、24 px，见 `src/styles/portal-surfaces.css`；本模块直接复用 CSS 变量。

## Components

行情行以公司、代码、价格和涨跌为主；小图可作为趋势补充。主图默认显示近期，范围靠按钮切换；IPO 标签区分已递交、交易所审核阶段、已定价、已上市和暂停或撤回，不同市场按可核验的阶段展示。

## Do's and Don'ts

- 卡片动画与世界地图共用缓动和时长；打开与关闭状态只维护一份。
- 保留键盘焦点、历史返回、滚动位置和减少动态效果设置。
- 不用行情颜色代替涨跌符号；不把延迟和网站刷新间隔混为一谈。
- 不嵌重型终端，不横向滚动，不让数据刷新挤动地图或重开浮层。

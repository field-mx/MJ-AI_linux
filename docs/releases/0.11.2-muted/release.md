# 0.11.2 低饱和主题上线记录

发布时间：2026-10-23T13:33:08.639005+08:00。网站：http://166.111.53.150:4173/?view=info 。

## 交付

已安装 extract-design-system 技能，固定来源提交 11a86581811b80f1f2d1c1198acebec69a59b4d4：
https://github.com/thedesignproject/agent-skills/tree/11a86581811b80f1f2d1c1198acebec69a59b4d4/skills/extract-design-system 。

对 https://artificialanalysis.ai/leaderboards/models 的公开 CSS、桌面及手机计算样式进行了取样，详细方法见 design-study.md。借鉴浅灰分区、黑白基底、胶囊导航、衬线标题、细边框和紧凑表格；结合用户要求，将界面强调色与图表系列改成低饱和灰绿、灰棕、灰蓝。没有复制原站专有字体或品牌素材。

主题变量集中于 src/styles/analysis-tokens.css；新增 design-system/artificial-analysis-tokens.json 记录参考变量及本地适配。登录注册、消息、筛选、按钮和焦点等界面状态同步更新。原始来源图片与品牌 Logo 保持原色，本站编辑封面仅在展示时降低饱和度。

## 验证

构建成功；64 项既有 Node 测试、8 项原功能浏览器检查以及 1 项主题专项浏览器检查通过。主题专项覆盖响应式网格、横向溢出、配色、图片处理及模型对比。

实际公网只读浏览器检查通过：版本 0.11.2、手机 390px 双列／768px 三列／1440px 四列；资讯图片、Logo、来源信息、简易选型、模型对比、排行榜、服务者入口与指南可用。截图和 live-browser-check.json 保存在本目录。

## 部署与数据

部署仅更新 7 个前端主题、版本、设计变量及验证脚本文件，未迁移认证、后端业务或数据格式。发布前已备份，服务和排名定时器均已恢复运行。发布前后用户、任务、会话、消息及订单数据摘要一致。

私有备份：/home/maxon/workspace/.runtime/ai-broker-backups/muted-theme-20261023-133307 。前版构建：/home/maxon/workspace/AI_Broker/dist-previous-portal-20261023-133307 。本次不包含独立候选版本中的认证及后台架构升级。

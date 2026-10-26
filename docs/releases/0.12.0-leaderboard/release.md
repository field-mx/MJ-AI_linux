# 0.12.0 AI榜单新版

已按用户要求上线：发现AI首屏大字“AI能做什么？”，导航“选AI”改为“AI榜单”，直接打开排名页，首屏大字“哪些AI好用？”。

榜单采用草图4701/4702的一大三小结构：智能—成本关系与厂商能力前沿折线（支持发布日期轴）、智能排行、输出速度排行、单任务成本排行。四图各自使用同一来源、同一评测配置的记录；原始尺度保留，不混合分数，不推算缺失指标。全球/国模、数据来源与搜索直接可见，模型库、高级筛选、CSV及模型对比仍保留。

参考：
- [Epoch ECI](https://epoch.ai/eci?view=graph&tab=release-date)
- [Artificial Analysis](https://artificialanalysis.ai/zh?capability-index=finance-and-accounting&intelligence-category=open-weights-vs-proprietary)

网页拆解技能CLI已调用，因缺少Chromium，改用现有Firefox读取参考页的实际样式、截图及公开表格；保留观察和适配结果，不宣称完整复制设计系统。

Artificial Analysis 为本次人工核验的19条公开节选（含8条国模、18条输出速度），页面明确标识采集日期及非完整榜单。其他自动来源仍沿用原有检查与缓存机制；当前来源未提供的速度/成本/日期显示缺失提示。AA未配置API密钥，因此不宣称自动实时同步。

验证：73项代码测试通过；19项浏览器用例通过（四图交互4、高级排名4、门户9、展示2）。线上浏览器逐一核对三张排行柱形数值与接口快照一致，验证四种来源、国模、Epoch发布日期图、提示框、320/390/768/1024/1600像素布局以及既有模型库和任务广场引导。

首次线上键盘提示框检查早于页面过渡完成；确认dataset.ready=false、监听器尚未挂载。改为页面交互就绪后检查，完整线上复验通过，未因此修改产品代码。

发布时间：2026-10-25T22:26:47.838419+08:00。
生产业务数据哈希保持不变；站点服务和内容更新timer均运行。部署备份：/home/maxon/workspace/.runtime/ai-broker-backups/leaderboard-20261025-222646。

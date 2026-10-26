# 0.10.3 资讯来源图片更新

已于 2026-10-23T11:54:28.309476+08:00 发布到现有 ai-broker.service，访问入口 http://166.111.53.150:4173/?view=info。

## 当前资讯来源

缓存共32条：Hugging Face 官方及社区博客8条，Qwen、deepseek-ai、meta-llama、mistralai 各6条公开模型仓库动态，共24条。仓库动态不是完整新闻报道；OpenRouter价格目录、Epoch/LiveBench等榜单不属于资讯来源。

## 本次真实上线内容

四条内容使用本地缓存的项目原图：NVIDIA Kumo 项目架构图、FairStress 研究图、IBM Granite Speech 5.0 英语评测图、Mistral LIDstral Arabic 评测图。它们标注“项目原图”，并不冒称原新闻封面。其余28条继续使用明确标注的“编辑配图”。

原图文件保持原始字节，记录SHA-256、来源、固定仓库版本、许可依据和核验时间；详情页提供出处、许可依据和本地许可全文。FairStress仓库采用MIT，NVIDIA项目仓库采用Apache-2.0；IBM和Mistral图片来自发布者自己的模型仓库文档，其仓库卡声明Apache-2.0，未发现图片单独排除条款。许可依据保存在config/news-presentation.json，不把任意“开源模型”的许可扩展到站外新闻照片。

首页图表完整缩放，详情页按自然比例呈现。来源图失败时回退编辑配图，隐藏失效原图的署名说明，避免归属误导。原有AI logo保留。

## 采集方式与边界

新增scripts/collect-news-images.py，依次提取OG、Twitter封面及正文图片，去重、解析相对路径、过滤头像和微型跟踪图，限制HTTPS主机、路径、页面大小、超时和并发，禁止跟随跳转。候选报告以0600权限保存于私有目录。此次扫描32页，22页有图片候选、0页抓取错误。发现候选不等于获准转载，不自动发布。

该工具是可重复执行的手动采集命令，本次未增加自动图片采集定时器。图片许可核实后，通过准确的资讯ID、原文URL、原标题关联到本地图片；未经核实的远程图片URL不直接成为公开封面。将来增加新来源或许可发生变化时需重新核实。

运行示例：

```bash
python3 scripts/collect-news-images.py --content /home/maxon/workspace/AI_Broker/data/content-store.json --output /home/maxon/workspace/.runtime/news-image-candidates.json
```

## 验证与数据保护

44项Node检查通过；6项采集工具检查通过；Firefox检查手机390、平板768和桌面1440布局、来源图显示、许可、图片故障回退通过。发布后对真实线上页面再做只读浏览器验证，记录与截图同目录。

发布前备份代码和数据，按白名单覆盖本次改动，不复制隔离工作区业务库。发布窗口业务库SHA-256保持不变。原有真实用户、任务、消息、订单、上传文件及SMTP配置保留。服务与原排名采集timer已恢复运行。本次为独立的0.10.3图片更新，不代表完整0.11重构已发布。

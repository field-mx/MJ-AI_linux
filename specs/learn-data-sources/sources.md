# 数据源核定结果（2026-11-12）

后续批准/实现：用户已接受有来源公司样本、上市与未上市分开及缺口标明，正式双曲线已在../learn-valuations完成验证。本文下列“尚未批准/未接入”描述保留的是a05214f研究交付时状态；数值/原始研究图不改写成产品数据。产品最终采用六上市历史与两公司官方融资公告，不使用State混合原始总量作为产品估值。

状态：已实际下载并绘制隔离研究图；尚未批准替换“全球AI产业估值”的统计口径，尚未接入产品。原页面候选78353f6保持不变。用户已要求估值曲线必需，不能以现有空曲线作为完成。

## 结论与建议

本轮检索、下载和字段核对尚未取得一份从2009年起、持续可更新、统一范围的全球AI产业总估值序列。不能据此断言世界上不存在这样的付费数据；只能说目前核实的公开来源不能直接满足全部条件。

建议采用可追溯的“AI相关公司样本估值”口径：上市公司历史市值与未上市公司有明确日期的融资估值分别呈现，展示覆盖公司数、单位、截至日期与来源，不合并不同口径、不把样本称作全球全量。历史缺口保留；如用户坚持原始全球全量语义，继续调查专业数据商的历史覆盖与使用授权，当前不虚构2009起总量。该建议涉及指标语义变化，依AGENTS关键决策规则须人工确认，不是常规UI选择。

## 已核实的候选来源

| 来源 | 实际可获得内容 | 覆盖与限制 | 当前取舍 |
| --- | --- | --- | --- |
| [CompaniesMarketCap](https://companiesmarketcap.com/nvidia/marketcap/) | 每公司美元市值历史公开表格；NVIDIA可回溯1999 | 已抓6家；Microsoft/NVIDIA/Baidu覆盖2009，Alphabet表从2014开始，不能猜测前段。公司整体市值包含非AI业务，当前样本回看历史有选择偏差 | 长历史市值来源候选，不能直接作为全球AI产业估值 |
| [State of AI World开放数据](https://stateofai.world/open-data) | 稳定JSON/CSV、逐公司来源/日期/置信、历史快照、移除记录；声明CC BY4.0 | 本次history有91个日期，2026-07-27至11-11；216条公司历史序列。当前entities为208公司+21部门；月份/不同文件版本不得当同一天统一覆盖。上市价格与未上市融资估值混合，含未核实项 | 可作为有标注的近期样本估值及公司资料候选，无法提供2009起历史 |
| [MSCI Global AI Index](https://www.msci.com/indexes/index/763670/msci-global-artificial-intelligence-index) | 发布者官方指数介绍、成分及当期市值指标 | AI主题上市公司范围；指数点位不能改名为产业估值；未验证可复用的长期市值序列接口 | 可交叉核对当期有范围的指标，不用于伪造估值曲线 |
| [Dealroom AI](https://dealroom.co/deep-dives/ai/) | VC支持、1990年后成立的AI初创企业合计enterprise value等 | 页面2026-10-12更新值23.5万亿美元，仅该范围；EV不同于股权市值。已检查公开图表，未找到可核实的2009起同口径EV时间序列；年度融资额不是估值 | 当期有范围指标线索；不将VC融资图替代估值图 |
| [The Artificial Index方法](https://theartificialindex.com/methodology) | 公开companies.json（100家公司）/releases.json（3894事件），包含金融事件与原出处 | 价值乘发布者指定AI归因比例；18家公司当前标illustrative。135 valuation事件中包括传闻；最早该类事件2022，非2009起全行业序列。companies.history无逐点日期，不能猜横轴 | 不作全行业估值基准；个别事件仅作为回查原始来源线索 |

### 使用条件

- State of AI World [许可与字段说明](https://stateofai.world/open-data)明确CC BY4.0，应保留署名/日期/链接；其[方法说明](https://stateofai.world/methodology)限定收录门槛：估值至少1亿美元且有可映射关系，天然不是全球公司总数。上市市值使用Yahoo Finance，未上市值为公开融资/报道标记，部门不单独计价。
- CompaniesMarketCap [服务条款第5项](https://companiesmarketcap.com/terms-of-service/)允许注明出处的编辑性分享，对其他非编辑/商业复用要求明确许可。当前仅隔离研究；正式自动接入前需要确定本站使用方式是否落入许可，或取得授权/改用有相应授权的数据。用户批准工程工作不替代来源方授权。
- 其他候选未核实自动再分发授权或稳定历史接口，不把“网页能读”写成“可任意整库商业复用”。未购买账号、联系第三方或绕过限制。

## 实际曲线与校验

工作区研究目录：`E:\Desktop\AI创业\.artifacts\mijie1109\learn-data-sources-20261112`。输入原始文件保留；capture-current.json绑定下载状态、时间、SHA256；sample-marketcap-current.json绑定6家公司各自HTML与解析值。外部HTML/JS没有执行。

`valuation-candidates.png` / `.svg`是实际数据绘图，非网站截图或最终效果。上图6家研究样本，18个年槽中13个完整（2014—2025年末及2026-11-12截至值），2009—2013因Alphabet缺失标空；上市前不计入、上市后缺失不补零。IPO日期尚需原始出处绑定，不将研究脚本直接提升正式采集器。

下图为State of AI World发布者原始总量，未把当前置信分类倒套历史，不以该总量冒充本站核实的全球值；2026-07-27至08-03的缺日期不跨越连线。两图不同范围，分开纵轴与日期，绝不拼接成一条历史。输出CSV保留完整美元单位；无平滑/估算补齐。

`plot-candidates.py`实际执行通过，逐年样本求和及缺失传播、历史日期唯一/递增、216条序列长度、91日总量与全部series逐项求和均通过。`candidate-verification.json`记录输出哈希。原始总量相符只是内部一致，不能证明每家公司真实估值均已独立核实。PNG已人工查看，文字/坐标/图例无溢出。

## 2026三大会统计新进展

- ICLR：原已核实[官方回顾](https://blog.iclr.cc/2026/03/31/a-retrospective-on-the-iclr-2026-review-process/)的19,525有效投稿、5,355录用，现有产品仅接入有效投稿。不能改名为全球论文数。
- ICML：已从[官方Press页面](https://icml.cc/Conferences/2026/Press)跟随链接找到[官方Fact Sheet](https://media.icml.cc/Conferences/ICML2026/ICML2026_Fact_Sheet.pdf)，写24,661主会投稿、6,552录用。与[UCL](https://www.ucl.ac.uk/engineering/news/papers-accepted-icml-2026)、[RIKEN](https://aip.riken.jp/news/icml2026/)等的23,918/6,352不同，不静默混用或声称差异已获解释；正式字段应明确“官方Fact Sheet主会投稿”，保留冲突记录，不能和ICLR有效投稿混成统一无说明总数。
- NeurIPS：[2026官方Press](https://neurips.cc/Conferences/2026/Press)当前列Fact Sheet到2025，已查官方博客/十月通讯，未查到2026主会完整统计的明确官方公告。[维也纳大学参会研究组](https://dm.cs.univie.ac.at/news/story/four-papers-accepted-at-neurips-2026)及作者录用消息记录30,709有效投稿/7,900录用，这是有身份的研究组引用，仍不冒充会议主办方统计。可列为待官方核对，未接入正式总数。

## 地图地点的独立核查进展

已实际HTTP200捕获[阿里官方FAQ](https://home.alibabagroup.com/en-US/faqs-corporate-information)杭州主要运营行政办公室、[智谱官方联系](https://www.zhipuai.cn/zh/contact)北京联系地址、[月之暗面官方关于](https://www.moonshot.cn/about)北京联系地址、[字节官方关于](https://www.bytedance.com/about/)北京创立地点。原始HTML及SHA在map-captures.json中；不把联系地址/创立地点一律说成唯一总部或今日总部。xAI查到[2026-01-06 SEC发行人申报](https://www.sec.gov/Archives/edgar/data/2079267/000089183626000001/0000891836-26-000001-index-headers.html)Palo Alto地址，但当前企业条款直取失败，保留历史截至日期，不宣称已核现址。正式地图配置尚未修改。

政策/学术资讯的额外来源、地图地点正式适配与统计口径仍待后续，本轮未声称完成全部数据缺口。没有改业务API、数据库、其他页面或依赖，也未部署。

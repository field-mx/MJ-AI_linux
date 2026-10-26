# 数据来源与内容更新

来源配置位于 `config/content-sources.json`，公开缓存位于 `data/content-store.json`，与账号、任务、消息所在的业务库分开。

## 已配置来源

| 来源 | 用途 | 更新方式与边界 |
|---|---|---|
| Hugging Face 官方博客 | AI 技术资讯 | RSS；保留原文地址和发布时间 |
| Qwen、DeepSeek、Meta Llama 的 Hugging Face 目录 | 模型公开动态 | 公开 API 元数据；仓库动态不能直接等同于独立评测结论 |
| OpenRouter | 模型目录、API 报价 | 官方目录 API；按明确配置、币种与计量单位记录 |
| Epoch AI ECI | 综合能力、区间、发布日期 | 公开 CSV，注明 Epoch AI 与 CC BY 4.0；保留 ECI 原始尺度 |
| LiveBench | 综合、编程、推理、科研等分项 | 公开同批次数据；仅在配置和覆盖一致时比较成绩与评测任务成本 |
| LiveCodeBench | 编程 pass@1 | 公开结果；比较覆盖同一题集的记录，保留题目时间窗 |
| Artificial Analysis | 智能、输出速度、单任务成本 | `config/ranking-public-snapshot.json` 人工节选，不是完整榜单或自动实时 API |

截至 0.12.0，AA 快照有 19 条配置、8 条国模、18 条有效输出速度。速度为同一行配置的 Median Tokens/s，成本为每项 Intelligence Index 任务的美元成本；不与其他目录中同名但未经核实的配置合并。

## 更新命令

先执行 `npm run setup`。以下为 Linux / macOS Shell 命令，输出参数必须是绝对路径：

```bash
# 验证来源，不发布新缓存
npm run ingest:content -- --dry-run --output "$PWD/data/content-store.json"

# 更新所有已启用来源
npm run ingest:content -- --output "$PWD/data/content-store.json"

# 只更新自动排名来源
npm run ingest:content -- --rankings --output "$PWD/data/content-store.json"

# 只导入已审核的 AA 人工快照
npm run ingest:content -- --source aa-public-snapshot --output "$PWD/data/content-store.json"
```

脚本对失败来源保留旧数据，返回报告并以非零状态提示失败；不要把部分更新误认为所有来源均更新成功。缓存发布使用写锁、revision 检查和临时文件替换，避免两个内容任务覆盖彼此。

五分钟定时器只表示检查频率，不保证原站每五分钟有新数据，也不保证每次网络请求成功。页面分别呈现原始日期、采集或成功检查日期、人工快照和过期状态。

## 资讯呈现

`config/news-presentation.json` 管理已审核的中文标题、通俗能力小标题、摘要、AI 实体关联、编辑排序和封面。采集、中文编辑和审核是不同步骤；未接入通用大模型翻译服务，不宣称所有新抓到的外文文章都已自动翻译。

- 卡片封面、正文原图与 AI Logo 分开管理。
- 列表编辑封面明确标识「AI生成 · 编辑配图」，不冒充真实报道照片或模型实测输出。
- 详情中的项目原图保留已记录的来源、许可及本地许可文件。
- 图片失败时回退至本地编辑封面，并同步变更说明。
- 原图与第三方标识的出处和使用条件仍适用，不能因仓库包含文件而视为项目统一授权。

## 比较原则

不同来源各自评分，不合成一个混合总榜。ECI 不是百分制；缺失值不按零分处理，性能未知不推算，速度、单任务成本与每百万 token 报价分别展示。厂商前沿线只连接已观测的改进记录，不代表预测模型或未发布产品。

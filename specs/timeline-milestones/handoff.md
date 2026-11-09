# 大众里程碑交接

状态：Implemented / Verified / Independent Review Passed。用户2026-11-09纠正上一版选题：从1990年代起，贵精不贵多，只选进入大众视野的AI突破；不要求读者会代码或懂计算机。承接已批准总范围，子Plan自行核查后推进，未要求单独人工审批。

当前目录12条：1997深蓝、2011 Watson/Siri、2016 AlphaGo战胜李世石、2020 AlphaFold、2022 DALL·E2/ChatGPT、2024 Sora/GPT-4o、2025 DeepSeek-R1/Veo3、2026 Seedance2.0。原78条偏专业目录完整归档在docs/archive/ai-timeline-technical-2026-11-09.json，不再作为当前公开清单。

呈现：从早到晚，正文解释发生了什么、为什么轰动、与普通人的关系；每条有原始资料及公众报道/机构传播记录。去掉专业分类栏，保留简单检索。增加棋盘、抢答和手机等贴合事件的明确科普示意；日期和边界可展开。没有拿论文日期代替AlphaGo比赛或R1推出，没有宣称Sora为世界首个视频生成器，Watson读题不暗示语音识别。

验证：最终191/191 Node隔离回归、双构建，Chrome与Edge均在360/390/768/1280/1920视口及实际运营表单、AlphaGo日期、Seedance官方/AP链接、中文关键词、刷新/筛选通过。一次全量出现Windows临时store.json重命名EPERM，日志保留在.execution/milestones-regression.log；单独4项案例流程及最终完整191项均通过，没有为绕过错误改案例或存储逻辑。

独立Review：只读Agent /root/review_a1集中审查完整包。P2为旧导入记录被人工分类/清除覆盖后仍可能撤回，现只要classification记录存在就保护；真实运营分类API→替换保持公开测试通过，reviewer定向复核Resolved。另修复测试脚本旧tech筛选残留。来源事实重点独立核对AlphaGo、Seedance、Sora、R1等；AP直链审查工具访问受限时采用AP署名转载核对，未谎称所有外链全文可读。

本地应用：在线备份publishing.sqlite.before-timeline-1794216685413.sqlite后，新建12条、撤回78条原始无人编辑旧目录、保护人工记录数0；所有旧记录与版本审计仍在。重复dry-run created0/skipped12/retired0/preservedEdited0。仅重启本地预览，账号业务JSON与新闻/榜单缓存哈希不变，实际http://localhost:4173/?view=timeline截图复核正常。

交付：源码与文档提交原feature/three-sections-comments；具体SHA见本文件所在Git历史及远程分支。未部署生产、未迁移生产数据库。维护方法见docs/AI_TIMELINE.md。

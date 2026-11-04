# 新闻信息流拆解与落地记录

2026-10-27。已使用本地 extract-design-system 技能与 dembrandt 浏览器提取器，在独立目录运行 --extract-only，不覆盖项目设计变量。

- 今日头条 https://www.toutiao.com/ ：浏览器完成截图；原始提取检测到#222222正文、#999999元信息、白色内容区，系统字体，18px标题链接与约16px次级链接；居中搜索、主题导航、来源时间与卡片留白可借鉴。工具normalized颜色输出为空，故保留raw记录而未将其视为完整设计系统。
- 搜狐 https://www.sohu.com/ ：自动提取器未捕获有效字体、颜色；补充浏览器截图和DOM观察确认搜索区、分层栏目、重点报道与时间信息。未宣称完整提取。
- X首页匿名请求受403限制。参考官方 https://help.x.com/en/using-x/x-timeline 对推荐／关注双时间线的说明，借鉴清晰栏目切换和新内容反馈。
- Instagram首页未提供可读取信息流。参考Meta官方 https://about.fb.com/news/2022/03/two-new-ways-to-control-your-instagram-feed/ 对图像信息流和排序控制的说明，借鉴图像优先、单卡信息层次；不声称读取到登录后页面。

落地：保留冷白灰绿主题与上图下文卡片；压缩引导区，信息流提供推荐／AI资讯、明确刷新和状态；统一图像比例、能力标题、原报道标题、摘要、署名与时间。用真实公开订阅补充中文内容，不伪造互动数或假装个人推荐算法。

资讯核验：量子位 https://www.qbitai.com/feed 、少数派 https://sspai.com/feed 、InfoQ https://www.infoq.cn/feed 、宝玉 https://s.baoyu.io/feed.xml 四个公开RSS均返回成功，白名单只接受各自站内文章。少数派当前周期没有AI主题文章时允许0条有效内容，避免混入手机和生活选购文章。机器之心RSS入口转向申请页 https://www.jiqizhixin.com/data-service ，暂未接入。

公开订阅仅生成短摘要和原文索引，原作者与时间保留；图片继续使用经过核验的可展示素材或明确标注的本地编辑配图，不把公开访问当作原图授权。

# 顶部导航修复 Plan

按已批准总Plan推进，未要求单独人工审批；方案自检通过。

1. 用隔离浏览器读取真实布局与文本Range，复现learn页问题，不动用户Edge会话。
2. 在src/styles.css的全局导航规则显式设置flex文字布局；收敛src/styles/news-feed.css重复的顶部网格/断点规则，桌面搜索限制宽度、手机保留底栏。
3. 新增scripts/test-header-ui.py覆盖多个宽度、文字边界及导航点击，截图检查；构建并运行已有导航前端测试。修改package/index资源版本与变更记录。
4. 本包集中只读独立Review，修复意见定向复核后提交到feature/three-sections-comments并同步GitHub。本地预览读取src，可直接查看修复。

风险：旧侧栏样式和多层断点覆盖造成文字外溢，故验证真实文字矩形，而非只比较容器宽度；移动底栏固定定位需保持.viewport参照，运营链接换行不遮挡品牌。全程不更改业务路由或账号权限。

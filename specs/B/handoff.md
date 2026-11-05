# B 交付状态

实现、Verify与独立Review通过，准备提交。所有现有公开资讯及获授权案例正文下使用共用评论组件；新教程/作品/论坛复用 contentId。

SQLite schema v2新增有内容身份外键的评论表，v1升级保留既有数据；publishing.sqlite和.initialized标记需一起备份。评论数据不能进入原始采集缓存、交易库或前端静态文件。

C/E 接入统一 resolver，不能因新类型改变评论身份。已有 reply 通知记录，E 增本人通知入口及动态可见性过滤。独立论坛发帖资格不得限制普通正式账号评论。

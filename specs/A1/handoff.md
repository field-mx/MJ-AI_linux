# A1 交付状态

实现、验证和独立 Review 通过，准备提交。候选版本 0.17.0-dev.1，未上线。

新首页与三个栏目、六方向说明、旧 URL 兼容、分类维护、身份/状态兼容导入已实现。SQLite 为 publishing.sqlite，.initialized 标记必须随备份保存；不自动从旧内容缓存修复损坏状态库。

测试与审查见 review.md。后续 A2 复用 publications/publicContent，不改变 contentId 和撤回语义。B 仍须为旧授权案例登记稳定身份，并根据当前授权实时阻止评论公开。

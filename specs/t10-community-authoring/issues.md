# T10 工程问题

| ID | 问题与边界 | 修复 / 实际证据 |
| --- | --- | --- |
| E01 | 后端方案自检发现不同新requestId的无变化写入若无限免费，可用大量receipt挤出最近500条的限频事实 | 仅精确同key同指纹成功重试免费，新key无变化post/举报去重也计请求配额，changed=false不改资源时间；backend-final-31.json含有意义的窗口绕过/重启回归，原29基线保留。 |
| E02 | 前端本人列表schema校验抛错后仍保留已赋值的坏DTO，显示伪“未命名帖子” | 改为通过校验才赋值，失败data=null且不报空；frontend-initial.log原失败、frontend-after-malformed-fix.log 22/22通过。 |
| E03 | 首轮完整365/366，production测试读旧dist0.17.8，与新package0.17.9不匹配 | 已关闭：原full-initial日志保留，build-initial后完整366/366过；CR01后完整367/367。不是放宽生产构建测试。 |
| E04 | 注册旧账号可能公开称呼为空/过长，新发布成功与T09公共作者投影不一致，ownDTO曾误标isPublic=true | 新published事务核fresh有效名称，旧不合格记录仍本人可读/撤回、isPublic=false，不改旧Auth/普通邮箱门槛。backend-author-name-increment.json定向3项通过，与先31项分列不相加。 |
| E05 | 工程实际截图公开确认checkbox继承全宽挤文字成竖排，首修后320仍337横溢 | 组件内checkbox18×18、span正常伸缩、表单block/border-box与子项min-width0；工程fresh320宽320、file/label宽266右293、desktop390截图/焦点实际过，原截图保留。工程初称E01，此表统一E05。 |
| E06 | B直接打开A已有编辑地址的404曾被前端当空新帖显示；后端仍拒改且未泄漏A文字，但UI含混 | 只有本账号local稿或从入口生成new=1安全随机ID才允许404新建；其他404明确不存在/非本人且无编辑表单。新旧草稿兼容，前端回归检查两分支。 |
| E07 | 首发ACK后本地继续输入虽正确保持，页面仍说“新帖子尚未公开”造成状态矛盾 | 已关闭：known item同步server-state/H1，工程fresh真实延迟ACK复验“已发布/编辑帖子”、新文字焦点保持且未发布，最终320正常；错误hidden legacy h1选择器诊断保留并纠正。 |
| E08 | 最后整合367中4个API因系统PORT0被HTTP客户端判bad port而在setup失败 | 基础设施flake，full-final-20261111T031530942.log原4因果栈保留；未改源码/测试helper/安全策略，原API9/9与完整367/367重跑通过（full-unchanged-after-bad-port-20261111T032109073.log）。不能写首轮全过。 |
| CR01 | 发布请求在途又选择图，图私有上传已提交但ACK未到；旧发布ACK见images[]未变，删草稿/跳转并abort新图，导致选择丢失 | 已关闭：ACK清理新增!uploading/发送序列不变条件，独立原真实PUT/upload延迟探针确认编辑器与local稿保持、随后图进稿、先确认公共Sent仍无图；frontend策略回归及最后367/367。 |

工程、完整独立代码Review与独立AI模拟用户已测范围均通过，用户U1另列。首个CR01正例mock topic不一致的测试工具失败、初期cookie/fixture/选择器/回包等待误判均保原日志，不当作产品通过或新产品失败。

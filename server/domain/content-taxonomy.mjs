export const directions = [
  ['research','科研','文献整理与实验辅助','公开论文、研究问题或实验记录','有出处的整理、可复核代码','核对原文和实验条件，不代替研究判断'],
  ['creative','图文创作','图片、视觉与内容制作','有权使用的素材、风格要求','可编辑图文与制作步骤','核对素材权利及生成结果'],
  ['writing','写作','提纲、草稿与文字润色','目标读者、事实资料与表达要求','提纲、草稿及校对清单','事实、引用和最终表达需人工审校'],
  ['operations','运营','内容策划与用户服务','业务目标、产品资料与反馈','运营方案、内容计划与客服草稿','不保证固定增长，实际效果需要验证'],
  ['development','开发','代码、网站与系统协作','功能清单、环境与测试样例','代码、测试结果与运行说明','检查安全、依赖和运行条件'],
  ['office','办公组织','表格、会议与资料整理','可处理的表格、记录和资料','结构化摘要、表格或自动化步骤','保护私人资料，人工核对关键数据']
].map(([id,name,task,input,output,conditions])=>({id,name,task,input,output,conditions}));
export const topics = [['company','大厂动态'],['research','前沿研究'],['release','模型发布'],['industry','行业新闻']].map(([id,name])=>({id,name}));
export const contentTypes = [['news','资讯'],['tutorial','教程'],['work','作品'],['case','案例']].map(([id,name])=>({id,name}));
const lenses={research:/论文|科研|实验|research|paper/i,creative:/图像|图片|绘图|视频|视觉|image|video/i,writing:/写作|文案|润色|writing/i,operations:/运营|营销|客服|推广|marketing/i,development:/代码|开发|编程|code|coding|软件/i,office:/办公|会议|表格|摘要|组织|excel/i};
export function autoClassification(item){
  const text=[item.displayTitle,item.summary,...(item.tags||[])].join(' ');
  return {applicationDirections:directions.filter(d=>lenses[d.id].test(text)).map(d=>d.id),contentType:item.contentType||'news',topic:topics.some(t=>t.id===item.topic)?item.topic:null,source:'auto',ruleVersion:'taxonomy-v1'};
}
export function validateClassification(value){
  const fail=()=>{throw Object.assign(Error('分类格式无效'),{status:400});};
  if(!value||typeof value!=='object'||!Array.isArray(value.applicationDirections)||value.applicationDirections.some(id=>!directions.some(d=>d.id===id))||!contentTypes.some(t=>t.id===value.contentType)||(value.topic!==null&&!topics.some(t=>t.id===value.topic)))fail();
  return {applicationDirections:[...new Set(value.applicationDirections)],contentType:value.contentType,topic:value.topic,source:'manual',ruleVersion:'taxonomy-v1'};
}

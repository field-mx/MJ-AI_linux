import {validTaskDeadline} from '../../src/modules/task-deadline.js';
import {taskIndustryIds} from './task-industry.mjs';
export function invalid(message,status=400){return Object.assign(new Error(message),{status});}
const lanes={quick:'quick',project:'expert',qa:'qa'};
export function normalizeTaskCategory({category,lane}={}) {
  const legacy={quick:'quick',expert:'project',qa:'qa'}[lane];
  if(category&&!lanes[category])throw invalid('任务分类无效');
  if(lane&&!legacy)throw invalid('任务类型无效');
  if(category&&legacy&&category!==legacy)throw invalid('分类与旧类型冲突');
  const value=category||legacy;
  if(!value)throw invalid('请选择任务分类');
  return {category:value,legacyLane:lanes[value]};
}
export function taskCategory(task){return task.category||({quick:'quick',expert:'project',qa:'qa'}[task.lane])||'unknown';}
export function migrateTaskCategories(input){
  const store=structuredClone(input),report=[];let changedCount=0;
  for(const task of store.demands||[]){const category=taskCategory(task);if(category==='unknown'){report.push({id:task.id,lane:task.lane,error:'unknown category'});continue;}if(task.category!==category){task.category=category;changedCount++;}}
  store.schemaVersion=2;return {store,report,changedCount};
}
export function validateTask(body){
  const {category,legacyLane}=normalizeTaskCategory(body);
  if(body.industryId&&(!taskIndustryIds.has(body.industryId)||typeof body.industryId!=='string'))throw invalid('任务所属行业无效');
  const title=String(body.title||'').trim(),description=String(body.description||'').trim(),budget=Number(body.budget);
  if(!title||title.length>80)throw invalid('标题需为 1—80 字');
  if(!description||description.length>2000)throw invalid('需求说明需为 1—2000 字');
  if(!Number.isFinite(budget)||budget<1||budget>1e6||Math.abs(budget*100-Math.round(budget*100))>1e-6)throw invalid('预算须为 1—1,000,000 元，最多两位小数');
  if(!validTaskDeadline(body.deadline))throw invalid('请选择有效的交付时间，指定日期不能早于北京时间今天');
  if(body.tags!==undefined&&!Array.isArray(body.tags))throw invalid('技能标签格式无效');
  const tags=[...new Set((body.tags||[]).map(x=>String(x).trim()).filter(Boolean))];
  if(tags.length>8||tags.some(x=>x.length>30))throw invalid('最多8项技能，每项不超过30字');
  if(body.requestId&&!/^[\w-]{1,100}$/.test(body.requestId))throw invalid('发布请求标识无效');
  return {category,lane:legacyLane,...(body.industryId?{industryId:body.industryId}:{}),title,description,budget:Math.round(budget*100)/100,deadline:body.deadline,tags};
}

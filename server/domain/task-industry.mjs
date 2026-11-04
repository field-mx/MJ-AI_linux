import {industries} from './industries.mjs';
export const taskIndustryIds=new Set(industries.map(i=>i.id));
// Legacy tasks remain untouched. Prefer publisher-supplied classification over text.
const hints={commerce:/电商|淘宝|京东|店铺|商品|网店/,marketing:/营销|内容策划|小红书|公众号|短视频|抖音/,software:/软件|小程序|网页|网站|代码|编程|\bcodex\b/i,manufacturing:/制造|工厂|生产线|设备巡检|工业/,education:/教育|教学|课件|课程|办公/,research:/科研|论文|文献|实验复现/};
export function taskIndustry(task){
 for(const id of [task.industryId,task.journeyContext?.industryId,task.context?.industryId])if(taskIndustryIds.has(id))return id;
 const named=industries.filter(i=>(task.tags||[]).some(tag=>tag===i.name||tag===i.id));if(named.length===1)return named[0].id;
 const matched=Object.entries(hints).filter(([,pattern])=>pattern.test(String(task.title||'')));return matched.length===1?matched[0][0]:null;
}

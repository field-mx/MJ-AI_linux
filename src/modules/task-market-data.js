const stable=value=>Array.isArray(value)?value.map(stable):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(key=>[key,stable(value[key])])):value;
function checkedTask(item){
 if(!item||typeof item!=='object'||Array.isArray(item)||typeof item.id!=='string'||!item.id||typeof item.title!=='string'||typeof item.description!=='string'||!Number.isFinite(item.budget)||typeof item.deadline!=='string'||typeof item.status!=='string'||!item.publisher||typeof item.publisher.id!=='string'||typeof item.publisher.name!=='string'||item.tags!==undefined&&(!Array.isArray(item.tags)||item.tags.some(tag=>typeof tag!=='string')))throw Error('任务资料暂时无法读取，请重试。');
 return item;
}
export function validateTaskPayload(payload,{detail=false}={}){
 if(!payload||typeof payload!=='object'||Array.isArray(payload))throw Error('任务资料暂时无法读取，请重试。');
 if(detail)checkedTask(payload.item);
 else{if(!Array.isArray(payload.items)||!Number.isSafeInteger(payload.total)||payload.total<0||!Number.isSafeInteger(payload.page)||payload.page<1||!Number.isSafeInteger(payload.pageSize)||payload.pageSize<1||payload.pageSize>50||payload.items.length>payload.pageSize||payload.items.length>payload.total)throw Error('任务列表暂时无法读取，请重试。');payload.items.forEach(checkedTask);}
 return payload;
}
export function taskMarketSignature(payload,{detail=false}={}){
 validateTaskPayload(payload,{detail});return JSON.stringify(stable(detail?{item:payload.item}:{items:payload.items,total:payload.total,page:payload.page,pageSize:payload.pageSize}));
}
export function taskReadError(error,{detail=false}={}){return Object.assign(new Error(detail&&error.status===404?'任务不存在或已下架，可返回任务广场查看其他机会。':error.status===400?(error.message==='预算条件无效'?'预算区间无效，请核对最低和最高预算后重新搜索。':'任务筛选条件无效，请修改筛选后重新搜索。'):'任务资料暂时无法读取，请重试。'),detail&&error.status===404?{status:404}:{});}

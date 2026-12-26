const chinaDate=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'});
export const beijingTaskDay=(now=Date.now())=>chinaDate.format(new Date(now));

export const deadlinePresets=[
 ['3 天内','3 天内'],['一周内','1 周内'],['2 周内','2 周内']
];
const accepted=new Set(['今天','一个月内','1 周内',...deadlinePresets.map(([value])=>value)]);
export function validTaskDeadline(value,now=Date.now()){
 if(accepted.has(value))return true;
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
 const day=new Date(value+'T00:00:00Z');
 return Number.isFinite(day.getTime())&&day.toISOString().slice(0,10)===value&&value>=beijingTaskDay(now);
}

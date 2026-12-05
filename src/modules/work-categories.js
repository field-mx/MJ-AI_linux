// Frontend mirror of config/work-categories.json.
// The data is inlined on purpose: the static build only ships src/, so reading the
// repository JSON at runtime would fail in the browser.

export const workCategories=[
 {id:'research',name:'科研辅助',subs:[{id:'science',name:'理科'},{id:'engineering',name:'工科'},{id:'humanities',name:'文科'},{id:'medicine',name:'医学'}]},
 {id:'content',name:'内容创作',subs:[{id:'writing',name:'写作润色'},{id:'media',name:'自媒体运营'},{id:'video-script',name:'视频脚本'}]},
 {id:'design',name:'美术设计',subs:[{id:'image',name:'图像生成'},{id:'ui',name:'UI/平面设计'},{id:'video',name:'视频制作'}]},
 {id:'data',name:'数据处理',subs:[{id:'analysis',name:'数据分析'},{id:'report',name:'报表可视化'},{id:'automation',name:'爬虫与自动化'}]},
 {id:'coding',name:'编程开发',subs:[{id:'engineering',name:'软件工程'},{id:'agent',name:'Agent 工具与插件'}]},
 {id:'office',name:'办公效率',subs:[{id:'doc',name:'文档与总结'},{id:'ppt',name:'PPT 演示'},{id:'service',name:'客服与流程'}]}
];

export const workTypes=[
 {id:'all',name:'全部'},
 {id:'app',name:'AI App / 软件'},
 {id:'skill',name:'Skill / 提示词'},
 {id:'case',name:'实战案例'}
];

// Legacy task/scenario ids used by the existing public application records.
export const legacyTaskMap={
 art:{category:'design',sub:'image'},
 rendering:{category:'design',sub:'video'},
 forecast:{category:'data',sub:'analysis'},
 finance:{category:'data',sub:'report'},
 research:{category:'research',sub:'science'},
 programming:{category:'coding',sub:'engineering'},
 agents:{category:'coding',sub:'agent'},
 writing:{category:'content',sub:'writing'},
 office:{category:'office',sub:'doc'},
 media:{category:'content',sub:'media'}
};

// The first known task id wins, so the most distinctive signal decides the bucket.
export const legacyTaskPriority=['art','rendering','forecast','finance','research','programming','agents','writing','office','media'];

// Legacy industryId directory of the existing application records.
export const legacyIndustryMap={
 research:{category:'research',sub:'science'},
 education:{category:'research',sub:'humanities'},
 software:{category:'coding',sub:'engineering'},
 manufacturing:{category:'data',sub:'analysis'},
 commerce:{category:'office',sub:'service'},
 marketing:{category:'content',sub:'media'}
};

export const defaultCategory={category:'office',sub:'doc'};

export const legacyWorkTypeMap={editorial_guide:'skill',source_case:'case'};
export const defaultWorkType='case';

const categoryIndex=new Map(workCategories.map(category=>[category.id,category]));
const typeIndex=new Map(workTypes.map(type=>[type.id,type]));

export const workCategoryIds=new Set(workCategories.map(category=>category.id));
export const workTypeIds=new Set(workTypes.map(type=>type.id));

export const workCategory=id=>categoryIndex.get(id)||null;
export const workType=id=>typeIndex.get(id)||null;
export const workSubcategories=categoryId=>categoryIndex.get(categoryId)?.subs||[];
export const isWorkCategory=id=>workCategoryIds.has(id);
export const isWorkSub=(categoryId,subId)=>workSubcategories(categoryId).some(sub=>sub.id===subId);
export const isWorkType=id=>workTypeIds.has(id);
export const workCategoryName=id=>categoryIndex.get(id)?.name||'';
export const workSubName=(categoryId,subId)=>workSubcategories(categoryId).find(sub=>sub.id===subId)?.name||'';
export const workTypeName=id=>typeIndex.get(id)?.name||'';

function resolveWorkType(item){
 if(isWorkType(item?.workType)&&item.workType!=='all')return item.workType;
 const mapped=legacyWorkTypeMap[item?.kind];
 return isWorkType(mapped)&&mapped!=='all'?mapped:defaultWorkType;
}

function resolveCategory(category,sub){
 if(!isWorkCategory(category))return null;
 if(!isWorkSub(category,sub))return {category,sub:workSubcategories(category)[0].id};
 return {category,sub};
}

/**
 * Maps a legacy application record (industryId / taskIds / scenarioId) onto the new
 * six-scenario tree. Always returns a valid {category, sub, type} triple.
 */
export function mapLegacyIndustryToCategory(item={}){
 const type=resolveWorkType(item);
 const direct=resolveCategory(item?.category,item?.sub);
 if(direct)return {...direct,type};
 const tasks=[...(Array.isArray(item?.taskIds)?item.taskIds:[]),...(item?.scenarioId?[item.scenarioId]:[])];
 for(const id of legacyTaskPriority){
  if(!tasks.includes(id))continue;
  const mapped=resolveCategory(legacyTaskMap[id]?.category,legacyTaskMap[id]?.sub);
  if(mapped)return {...mapped,type};
 }
 const industries=[item?.industryId,...(Array.isArray(item?.industryIds)?item.industryIds:[])].filter(id=>typeof id==='string'&&id);
 for(const id of industries){
  const mapped=resolveCategory(legacyIndustryMap[id]?.category,legacyIndustryMap[id]?.sub);
  if(mapped)return {...mapped,type};
 }
 return {category:defaultCategory.category,sub:defaultCategory.sub,type};
}

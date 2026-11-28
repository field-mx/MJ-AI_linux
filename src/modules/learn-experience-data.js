export const learnChapters=[['past','过去'],['present','现在'],['future','将来']];
export const learnSection=route=>['past','present','future'].includes(route.section)?route.section:'past';
export async function loadLearnExperience(route,get){
 const section=learnSection(route),failed=[],load=async(path,query)=>{try{const data=await get(path,query);if(!data||typeof data!=='object'||!data.meta||typeof data.meta!=='object')throw Error('Invalid public knowledge data');const invalid=path==='/api/public/landscape'?!Array.isArray(data.locations)||!Array.isArray(data.conferences)||!Array.isArray(data.stories):!Array.isArray(data.items)||data.items.some(row=>!row||typeof row.id!=='string');const invalidChart=path==='/api/public/timeline'&&['chartItems','dailyItems'].some(key=>data[key]!==undefined&&(!Array.isArray(data[key])||data[key].some(row=>!row||typeof row.id!=='string'||typeof row.eventDate!=='string')));
 if(invalid||invalidChart)throw Error('Invalid public knowledge data');return data;}catch(error){if(error.name==='AbortError')throw error;failed.push(path);return {items:[],meta:{hasError:true}};}};
 const data={section,failed};
 if(section==='past')[data.timeline,data.landscape]=await Promise.all([load('/api/public/timeline'),load('/api/public/landscape')]);
 if(section==='present'){
  [data.companies,data.landscape]=await Promise.all([load('/api/public/companies',{scope:route.scope==='domestic'?'domestic':'global',company:route.company}),load('/api/public/landscape')]);
 }
 if(section==='future'&&(route.company||route.panel==='directions'))data.directions=await load('/api/public/companies/directions',{scope:route.scope==='domestic'?'domestic':'global',company:route.company});
 return data;
}
export function learnExperienceSignature(data){return JSON.stringify(data,(key,value)=>['revision','lastAttemptAt','lastCompletedAt','lastSuccessAt','running'].includes(key)?undefined:value);}

export async function loadLearnJourney(route,get){
 const pending=new Map(),shared=(path,query)=>{const key=path+JSON.stringify(query||{});if(!pending.has(key))pending.set(key,Promise.resolve().then(()=>get(path,query)));return pending.get(key);};
 const entries=await Promise.all(['past','present','future'].map(async section=>[section,await loadLearnExperience({...route,section},shared)]));
 return Object.fromEntries(entries);
}

const normalized=value=>String(value||'').normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' ').replace(/\s*\/\s*/g,'/');
const publicFields=['id','name','region','regionNote','summary','features','products','officialUrl','evidenceUrls','curatedAt','officialTitle','officialDescription','officialSourceUrl','originalUpdatedAt','firstSeenAt','lastChangedAt'];
export function companyAttribution(model,config,snapshot={}){
 const labels=[normalized(model.creatorName),normalized(model.sourceKey?.split('/')[0])].filter(Boolean),matches=new Set();
 for(const company of config.companies)if((company.creatorAliases||[]).some(alias=>labels.includes(normalized(alias))))matches.add(company.id);
 if(matches.size!==1)return {companyId:null,companyName:null,companyRegion:null,companyRelationshipStatus:matches.size?'conflict':'unknown'};
 const company=config.companies.find(c=>matches.has(c.id));
 const stored=(snapshot.companies||[]).find(c=>c.id===company.id);if(stored?.published===false)return {companyId:null,companyName:null,companyRegion:null,companyRelationshipStatus:'unavailable'};
 return {companyId:company.id,companyName:stored?.name||company.name,companyRegion:stored?.region||company.region,companyRelationshipStatus:'matched'};
}
export function publicCompanies(snapshot,config,status,query={}){
 const stored=new Map((snapshot.companies||[]).map(c=>[c.id,c]));
 const all=config.companies.map(seed=>({...seed,...stored.get(seed.id)})).filter(c=>c.published!==false);
 const visible=all.filter(c=>(query.scope!=='domestic'||c.region==='CN')&&(!query.company||c.id===query.company));
 const models=snapshot.models.filter(m=>m.active!==false).map(m=>({...m,...companyAttribution(m,config,snapshot)}));
 const items=visible.map(c=>{
  const matching=models.filter(m=>m.companyId===c.id),source=(snapshot.companySources||[]).find(s=>s.id===c.sourceId);
  return {...Object.fromEntries(publicFields.map(k=>[k,c[k]??null])),needsCheck:Boolean(c.sourceConflict?.fields?.length),modelCount:matching.length,models:matching.slice(0,3).map(m=>({id:m.id,displayName:m.displayName,configurationLabel:m.configurationLabel||m.versionLabel||null})),source:source?{name:source.name,status:source.status,needsCheck:Boolean(source.needsCheck),lastAttemptAt:source.lastAttemptAt||null,lastSuccessAt:source.lastSuccessAt||null,lastContentChangeAt:source.lastContentChangeAt||null}:null};
 });
 return {items,total:items.length,meta:{revision:snapshot.revision||0,scope:query.scope==='domestic'?'domestic':'global',selectedCompany:query.company||null,selectionMissing:Boolean(query.company&&!items.length),scheduled:status?.scheduled||false,intervalSeconds:Math.min(86400,...config.sources.filter(s=>s.enabled!==false).map(s=>s.intervalSeconds||86400)),lastCompletedAt:snapshot.companyRefresh?.lastCompletedAt||null,lastContentChangeAt:snapshot.companyRefresh?.lastContentChangeAt||null,hasError:Boolean(snapshot.readError||status?.lastError)}};
}

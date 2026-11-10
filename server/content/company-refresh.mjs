import {existsSync,readFileSync} from 'node:fs';import {createHash} from 'node:crypto';
import {emptyContent,validateContent,publishContentSnapshot} from '../storage/content-store.mjs';
import {withContentJobLock} from '../storage/content-job-lock.mjs';import {fetchSource} from './fetch-source.mjs';
const hash=value=>createHash('sha256').update(JSON.stringify(value??null)).digest('hex');
const same=(a,b)=>hash(a)===hash(b);
const autoFields=['officialTitle','officialDescription','officialSourceUrl','originalUpdatedAt'];
const curatedFields=['name','region','regionNote','summary','features','products','officialUrl','evidenceUrls','curatedAt'];
function plain(value=''){return String(value).replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1').replace(/<(script|style)\b[\s\S]*?<\/\1>/gi,' ').replace(/<[^>]*>/g,' ').replace(/&(?:amp|lt|gt|quot|apos|nbsp|#\d+|#x[\da-f]+);/gi,x=>{const key=x.slice(1,-1),n=key[0]==='#'?key[1].toLowerCase()==='x'?parseInt(key.slice(2),16):Number(key.slice(1)):0;return key[0]==='#'?n>0&&n<=0x10ffff?String.fromCodePoint(n):'':({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '}[key.toLowerCase()]||'');}).replace(/\s+/g,' ').trim();}
export function parseCompanyPage(html,source,at){
 if(source.format==='json'){
  if(!html||typeof html!=='object'||Array.isArray(html)||typeof html.login!=='string'||!source.expectedLogin||html.login.toLowerCase()!==source.expectedLogin.toLowerCase()||source.expectedOrganizationId!==undefined&&html.id!==source.expectedOrganizationId)throw Error('Organization identity changed');
  for(const key of ['name','description','updated_at'])if(html[key]!==undefined&&html[key]!==null&&typeof html[key]!=='string')throw Error('Organization metadata schema changed');
  const title=plain(html.name||html.login),description=html.description?plain(html.description):null,updated=html.updated_at||null;
  if(!title||title.length>300||description?.length>3000||updated&&(!Number.isFinite(Date.parse(updated))||Date.parse(updated)>Date.parse(at)+300000))throw Error('Invalid organization metadata');
  return {officialTitle:title,officialDescription:description,officialSourceUrl:source.endpoint,originalUpdatedAt:updated?new Date(updated).toISOString():null,sourceSnapshot:{url:source.endpoint,login:html.login,title,description,originalUpdatedAt:updated,hash:hash(html),checkedAt:at}};
 }
 if(typeof html!=='string'||/<!ENTITY/i.test(html))throw Error('Invalid company page');
 const body=plain(html).toLowerCase();if(!(source.requiredText||[]).length||!source.requiredText.every(t=>body.includes(t.toLowerCase())))throw Error('Company identity evidence changed');
 const meta={};
 for(const tag of html.matchAll(/<meta\b[^>]*>/gi)){
  const attrs={};for(const a of tag[0].matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g))attrs[a[1].toLowerCase()]=a[2]??a[3]??a[4];
  if(attrs.property||attrs.name)meta[(attrs.property||attrs.name).toLowerCase()]=plain(attrs.content||'');
 }
 const titles=[meta['og:title'],plain(html.match(/<title(?:\s[^>]*)?>([\s\S]*?)<\/title>/i)?.[1])].filter(Boolean);
 const title=source.titleIncludes?.length?titles.find(value=>source.titleIncludes.some(t=>value.toLowerCase().includes(t.toLowerCase()))):titles[0],description=meta['og:description']||meta.description;
 if(!title||title.length>300||!description||description.length<12||description.length>3000)throw Error('Company metadata missing or ambiguous');
 if(source.titleIncludes?.length&&!source.titleIncludes.some(t=>title.toLowerCase().includes(t.toLowerCase())))throw Error('Company title identity changed');
 const modified=meta['article:modified_time'],ms=Date.parse(modified);
 if(modified&&(!Number.isFinite(ms)||ms>Date.parse(at)+300000))throw Error('Invalid source update time');
 return {officialTitle:title,officialDescription:description,officialSourceUrl:source.endpoint,originalUpdatedAt:modified?new Date(ms).toISOString():null,sourceSnapshot:{url:source.endpoint,title,description,originalUpdatedAt:modified||null,hash:hash(html),checkedAt:at}};
}
function mergeCompany(old,seed,derived,at){
 const incoming={...seed,...derived},keys=[...curatedFields,...autoFields];
 if(!old)return {...incoming,published:true,firstSeenAt:at,lastChangedAt:at,sourceBaseline:Object.fromEntries(keys.map(k=>[k,incoming[k]??null]))};
 const next={...old,sourceId:seed.sourceId,sourceSnapshot:derived.sourceSnapshot},conflicts=new Set(old.sourceConflict?.fields||[]);
 for(const key of keys){
  if(same(old[key],incoming[key]))conflicts.delete(key);
  else if(old.sourceBaseline&&same(old[key],old.sourceBaseline[key])){next[key]=incoming[key];conflicts.delete(key);}
  else if(old.sourceBaseline&&!same(incoming[key],old.sourceBaseline[key]))conflicts.add(key);
 }
 next.sourceBaseline=Object.fromEntries(keys.map(k=>[k,incoming[k]??null]));
 if(conflicts.size)next.sourceConflict={fields:[...conflicts],checkedAt:at};else delete next.sourceConflict;
 if(!same(keys.map(k=>old[k]),keys.map(k=>next[k])))next.lastChangedAt=at;
 return next;
}
export function createCompanyRefresh({config,outputPath,fetchImpl,now=Date.now,setIntervalImpl=setInterval,clearIntervalImpl=clearInterval}){
 const sources=config.sources.filter(s=>s.enabled!==false),read=()=>existsSync(outputPath)?validateContent(JSON.parse(readFileSync(outputPath,'utf8'))):emptyContent();let timer=null,pending=null,lastError=null,stopped=false;
 const status=()=>({scheduled:timer!==null&&!stopped,running:Boolean(pending),lastError});
 async function collect(){return withContentJobLock(outputPath,async()=>{
  const before=read(),at=new Date(now()).toISOString(),batches=await Promise.all(sources.map(async source=>{
   const old=(before.companySources||[]).find(s=>s.id===source.id),seed=config.companies.find(c=>c.sourceId===source.id);if(!seed)return null;
   const policyHash=hash({source,seed}),priorValidators=old?.policyHash===policyHash?old.validators||{}:{};
   if(old?.policyHash===policyHash&&old.lastAttemptAt&&now()-Date.parse(old.lastAttemptAt)<(source.intervalSeconds||86400)*1000)return null;
   const state={...old,id:source.id,name:source.name,lastAttemptAt:at,policyHash,validators:priorValidators};
   try{
    const u=new URL(source.endpoint);if(u.protocol!=='https:'||u.port&&u.port!=='443'||u.username||u.password||!source.allowedHosts?.includes(u.hostname))throw Error('Invalid company endpoint');
    const response=await fetchSource({...source,format:source.format||'html'},{fetchImpl,metadata:true,validators:priorValidators});if(response.notModified&&!priorValidators.etag&&!priorValidators.lastModified)throw Error('Unsolicited 304');
    const derived=response.notModified?null:parseCompanyPage(response.body,source,at);
    return {seed,derived,state:{...state,status:'ready',needsCheck:false,lastSuccessAt:at,validators:{etag:response.etag||priorValidators.etag,lastModified:response.lastModified||priorValidators.lastModified}}};
   }catch{return {seed,derived:null,state:{...state,status:old?.lastSuccessAt?'stale':'unavailable',needsCheck:true}};}
  }));
  if(!batches.some(Boolean))return status();
  const current=read(),next=structuredClone(current),map=new Map((current.companies||[]).map(c=>[c.id,c]));next.companySources=next.companySources||[];let changed=false;
  for(const batch of batches.filter(Boolean)){
   let sourceChanged=false;
   if(batch.derived){const old=map.get(batch.seed.id),merged=mergeCompany(old,batch.seed,batch.derived,at);sourceChanged=!old||[...curatedFields,...autoFields].some(k=>!same(old[k],merged[k]));map.set(merged.id,merged);}
   changed ||=sourceChanged;next.companySources=next.companySources.filter(s=>s.id!==batch.state.id).concat({...batch.state,...(sourceChanged?{lastContentChangeAt:at}:{})});
  }
  next.companies=[...map.values()];next.companyRefresh={...next.companyRefresh,lastCompletedAt:at,...(changed?{lastContentChangeAt:at}:{})};next.generatedAt=at;next.revision=current.revision+1;publishContentSnapshot(next,{targetPath:outputPath,expectedRevision:current.revision});lastError=null;
 });}
 const trigger=()=>{if(stopped||pending)return status();pending=collect().catch(()=>lastError='公司资料检查暂未完成，保留可靠版本。').finally(()=>pending=null);return status();};
 return {status,trigger,settled:()=>pending||Promise.resolve(),start(){stopped=false;trigger();timer=setIntervalImpl(trigger,60000);timer?.unref?.();},stop(){stopped=true;if(timer!==null)clearIntervalImpl(timer);timer=null;}};
}

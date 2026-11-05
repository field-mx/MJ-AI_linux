import {createHash} from 'node:crypto';
const browserEvents=new Set(['exposure','click','query','zero_result','read']);
export function createEvents(store,{now=()=>Date.now()}={}){
 let lastCleanup=0;
 function prune(){
  for(const row of store.list('event').filter(e=>e.at<now()-30*86400000)){const day=new Date(row.at).toISOString().slice(0,10),id=day+':'+row.type,old=store.get('eventAggregate',id)||{id,day,type:row.type,count:0};store.put('eventAggregate',id,{...old,count:old.count+1});store.remove('event',row.id);}
  for(const row of store.list('eventAggregate'))if(Date.parse(row.day)<now()-180*86400000)store.remove('eventAggregate',row.id);
 }
 function cleanup(){store.tx(prune);lastCleanup=now();}
 cleanup();const cleanupTimer=setInterval(()=>{try{cleanup();}catch{}},3600000);cleanupTimer.unref?.();
 function record(value,server=false){
  if(!value||typeof value!=='object'||!browserEvents.has(value.type)&&!server)throw Object.assign(Error('不支持的事件'),{status:400});
  const key=String(value.requestId||value.eventId||'');if(!/^[\w:-]{8,120}$/.test(key))throw Object.assign(Error('事件标识无效'),{status:400});
  const id=(server?'server:':'browser:')+key;
  if(now()-lastCleanup>=3600000)cleanup();
  return store.tx(()=>{
   const old=store.get('event',id);if(old)return old;
   if(server&&store.get('serverFact',id))return {id,duplicate:true};
   const anon=String(value.anonymousId||'');if(!server&&!/^[\w-]{8,80}$/.test(anon))throw Object.assign(Error('匿名会话标识无效'),{status:400});
   if(!server&&!['news','model','task','provider','page','search','post','case'].includes(value.objectType))throw Object.assign(Error('统计对象无效'),{status:400});
   const recent=store.list('event').filter(e=>e.anonymousId===anon&&now()-e.at<60000);if(!server&&recent.length>=120)throw Object.assign(Error('事件过于频繁'),{status:429});
   const clean={id,type:value.type,objectType:String(value.objectType||'').slice(0,30),objectId:String(value.objectId||'').slice(0,120),source:String(value.source||'').slice(0,40),position:Number.isSafeInteger(value.position)?Math.max(0,Math.min(value.position,1000)):0,ruleVersion:'discovery-v1',at:now(),serverTime:new Date(now()).toISOString(),origin:server?'server':'browser',verified:server,anonymousId:server?null:anon};
   if(!server){
    clean.source=['home','info','applications','search','article','models','market','expert','rankings','use-ai','learn','community','post','case'].includes(value.source)?value.source:'other';
    if(!/^[\w:-]{1,120}$/.test(clean.objectId))clean.objectId='unknown';
   }
   if(['query','zero_result'].includes(value.type))Object.assign(clean,{objectType:'search',objectId:'all',queryLength:Math.max(0,Math.min(Number(value.queryLength)||0,200)),resultCount:Math.max(0,Number(value.resultCount)||0)});
   store.put('event',id,clean);
   if(server)store.put('serverFact',id,{id,type:value.type,firstRecordedAt:now()});
   return clean;
  });
 }
 function metrics(){
  const cutoff=now()-30*86400000;const rows=store.list('event');const live=rows.filter(e=>e.at>=cutoff);
  prune();
  const counts={};for(const e of live)counts[e.type]=(counts[e.type]||0)+1;
  const queries=live.filter(e=>e.type==='query'),reads=live.filter(e=>e.type==='read');let returning=0;const observed=new Set();
  for(const e of reads.sort((a,b)=>a.at-b.at)){const key=e.anonymousId+':'+e.objectId;if(observed.has(key))returning++;observed.add(key);}
  return {counts,zeroResultRate:queries.length?queries.filter(e=>e.resultCount===0).length/queries.length:null,observedReadRevisits:returning,observedReadRevisitRate:reads.length?returning/reads.length:null,verifiedContacts:live.filter(e=>e.type==='contact_created'&&e.verified).length,rawRetentionDays:30,aggregateRetentionDays:180,aggregate:store.list('eventAggregate'),note:'最近30天短期匿名会话统计；联系不等于成交，暂无可核实的真实成交结果。'};
 }
 return {record,metrics:()=>store.tx(metrics),cleanup,stop:()=>clearInterval(cleanupTimer),server:(type,objectId,key=objectId,objectType='project')=>{try{return record({type,objectType,objectId,requestId:type+':'+createHash('sha256').update(String(key)).digest('hex')},true);}catch{return null;}}};
}

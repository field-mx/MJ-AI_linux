import {loadInfoFeed,infoItemKey} from './info-feed-data.js';

function combine(batches){
 const first=batches[0],last=batches.at(-1),seen=new Set(),items=[];
 for(const batch of batches)for(const item of batch.items){const key=infoItemKey(item);if(!seen.has(key)){seen.add(key);items.push(item);}}
 return {...first,items,total:last.total,lastPage:last.page,loadedPages:batches.length,batches,
  hasMore:last.items.length>0&&last.page*last.pageSize<last.total,
  meta:{...first.meta,hasError:batches.some(batch=>batch.meta?.hasError)}};
}
async function windowFrom(first,depth,loadPage){
 const wanted=Math.min(10000,Math.max(1,Number(depth)||1),Math.max(1,Math.ceil(first.total/first.pageSize)-first.page+1));
 const batches=[first];
 for(let offset=1;offset<wanted;offset+=2){
  const requested=Array.from({length:Math.min(2,wanted-offset)},(_,i)=>first.page+offset+i);
  const loaded=await Promise.all(requested.map(async page=>{const data=await loadPage(page);if(data.page!==page)throw Error('资讯批次不匹配，请重试');return data;}));
  batches.push(...loaded);
 }
 return batches;
}
export async function loadInfoFeedWindow(route,get,depth=1){
 const first=await loadInfoFeed(route,get);
 return combine(await windowFrom(first,depth,page=>loadInfoFeed({...route,page},get)));
}
export function createInfoFeedStream(initial,loadPage){
 let batches=initial.batches?.length?[...initial.batches]:[initial],pending=null;
 const payload=()=>combine(batches);
 return {
  get payload(){return payload();},
  get hasMore(){return payload().hasMore;},
  replace(data){batches=data.batches?.length?[...data.batches]:[data];},
  more(){
   if(pending)return pending;
   if(!payload().hasMore)return Promise.resolve({payload:payload(),added:[]});
   const next=batches.at(-1).page+1;
   pending=(async()=>{
    const data=await loadPage(next);
    if(data.page!==next)throw Error('资讯批次不匹配，请重试');
    const known=new Set(payload().items.map(infoItemKey));
    batches.push(data);
    const result=payload();
    return {payload:result,added:result.items.filter(item=>!known.has(infoItemKey(item)))};
   })().finally(()=>{pending=null;});
   return pending;
  },
  async refresh({commit=true}={}){
   if(pending)await pending.catch(()=>{});
   const first=await loadPage(batches[0].page);
   const fresh=await windowFrom(first,batches.length,loadPage);
   if(commit)batches=fresh;
   return combine(fresh);
  }
 };
}

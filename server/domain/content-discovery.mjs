import {directions,topics,contentTypes} from './content-taxonomy.mjs';
const synonyms=[['网站','网页','站点'],['编程','代码','开发','coding','code'],['表格','excel','电子表格'],['写作','文案','撰写'],['图片','图像','绘图'],['科研','论文','文献']];
export function searchTerms(q=''){
 return String(q).trim().toLowerCase().split(/\s+/).filter(Boolean).slice(0,12).map(term=>synonyms.find(group=>group.includes(term))||[term]);
}
export function relevance(item,q){
 const groups=searchTerms(q),title=[item.displayTitle||item.displayName||item.title||'',item.headline||'',item.creatorName||''].join(' ').toLowerCase(),tags=(item.tags||item.skills||[]).join(' ').toLowerCase(),body=(String(item.summary||item.description||item.bio||'')+' '+String(item.bodyText||'')).toLowerCase();
 let score=0;for(const group of groups){const part=Math.max(...group.map(t=>title.includes(t)?8:tags.includes(t)?5:body.includes(t)?1:0));if(!part)return -1;score+=part;}return score;
}
export function selectNews(items,q={},requireImage=true){
 for(const [key,values] of [['direction',[...directions.map(d=>d.id),'unclassified']],['topic',topics.map(t=>t.id)],['contentType',contentTypes.map(t=>t.id)]])if(q[key]&&!values.includes(q[key]))throw Object.assign(Error('内容筛选无效'),{status:400});
 if(String(q.q||'').length>200)throw Object.assign(Error('查询过长'),{status:400});
 const result=items.filter(x=>x.published!==false&&(!requireImage||x.cardEligible||x.platformAuthored||['tutorial','work'].includes(x.contentType))&&(!q.category||x.category===q.category)&&(!q.industry||x.industryIds?.includes(q.industry))&&(!q.direction||(q.direction==='unclassified'?!x.applicationDirections?.length:x.applicationDirections?.includes(q.direction)))&&(!q.topic||x.topic===q.topic)&&(!q.contentType||x.contentType===q.contentType)&&(!q.entityId||x.entityIds?.includes(q.entityId))&&relevance(x,q.q)>=0);
 const quality=x=>(x.featuredOrder!==undefined?5:0)+(x.canonicalUrl?1:0);
 result.sort((a,b)=>(q.q?relevance(b,q.q)-relevance(a,q.q):0)||(q.sort==='recommended'?quality(b)-quality(a):0)||String(b.publishedAt||'').localeCompare(String(a.publishedAt||'')));
 // Keep a recent item in recommendation discovery even without historic clicks.
 if(q.sort==='recommended'&&!q.q&&result.length>3){const fresh=[...result].sort((a,b)=>String(b.publishedAt||'').localeCompare(String(a.publishedAt||'')))[0];result.splice(result.indexOf(fresh),1);result.splice(1,0,fresh);}
 return result.map(x=>({...x,recommendationReason:q.q?'标题、标签与内容相关':q.direction?'同一应用方向':x.featuredOrder!==undefined?'编辑精选':'近期更新',recommendationVersion:'discovery-v1'}));
}

import {createHash} from 'node:crypto';
import {presentNews} from '../content/news-media.mjs';
import {validNews} from './application-search.mjs';
import {validateValuations,publicValuations} from './valuations.mjs';
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
export const landscapeMonth=at=>new Date(Date.parse(at)+8*3600000).toISOString().slice(0,7);
export function validateLandscape(data){
 validateValuations(data);
 const month=value=>typeof value==='string'&&/^\d{4}-(?:0[1-9]|1[0-2])$/.test(value),time=value=>value==null||typeof value==='string'&&/^\d{4}-\d{2}-\d{2}T/.test(value)&&Number.isFinite(Date.parse(value));
 if(data.landscapeSources!==undefined&&(!Array.isArray(data.landscapeSources)||data.landscapeSources.some(s=>!s||typeof s.id!=='string'||!s.id||!['ready','unavailable','stale'].includes(s.status)||!month(s.month)||s.lastSuccessMonth!=null&&!month(s.lastSuccessMonth)||s.published!==undefined&&typeof s.published!=='boolean'||['lastAttemptAt','lastSuccessAt','lastContentChangeAt'].some(key=>!time(s[key]))||s.submissions!=null&&(!Number.isSafeInteger(s.submissions)||s.submissions<1||s.submissions>10000000))))throw Error('Invalid landscape snapshot');
 if(data.landscapeRefresh!==undefined&&(!data.landscapeRefresh||typeof data.landscapeRefresh!=='object'||Array.isArray(data.landscapeRefresh)||!time(data.landscapeRefresh.lastCompletedAt)))throw Error('Invalid landscape refresh');
}
export function publicLandscape(snapshot,config,companies,status,newsConfig,at=new Date().toISOString()){
 const safeTime=value=>typeof value==='string'&&Number.isFinite(Date.parse(value))?value:null;
 const visible=new Set(companies.items.map(c=>c.id)),locations=config.locations.filter(p=>visible.has(p.companyId));
 const conferences=config.conferences.map(source=>{
  const stored=(snapshot.landscapeSources||[]).find(s=>s.id===source.id),count=stored?.published===false?null:Number.isSafeInteger(stored?.submissions)?stored.submissions:source.seed?.submissions??null,lastSuccessAt=safeTime(stored?.lastSuccessAt);
  return {id:source.id,name:source.name,year:source.year,submissions:count,scope:source.seed?.scope||'有效投稿；并非录用数',sourceUrl:source.endpoint,sourcePublishedAt:source.sourcePublishedAt||null,curatedAt:source.seed?.curatedAt||null,month:typeof stored?.lastSuccessMonth==='string'?stored.lastSuccessMonth:null,lastAttemptAt:safeTime(stored?.lastAttemptAt),lastSuccessAt,status:['ready','stale','unavailable'].includes(stored?.status)?stored.status:'not-checked',provenance:lastSuccessAt?'公开来源自动核对':source.seed?'有出处的人工初始化；尚未自动核对':'尚未核实该口径'};
 });
 const candidates=snapshot.news.filter(n=>n.published!==false&&validNews(n,Date.parse(at))&&!snapshot.sources.some(s=>s.id===n.sourceId&&s.kind&&s.kind!=='news')).sort((a,b)=>String(b.publishedAt||'').localeCompare(a.publishedAt||''));
 const storyKey=row=>{const url=new URL(row.canonicalUrl);url.hash='';for(const key of [...url.searchParams.keys()])if(/^utm_|^(from|spm)$/i.test(key))url.searchParams.delete(key);return url.href;};
 const used=new Set(),rules=[['life','AI与日常生活',/短剧|视频创作|日常|生活|电商|购物|客服|办公|AI.*变现|文案|设计师/],['industry','政策与产业',/政策|监管|国家|国务院|股市|股票|产业|融资|估值|上市|投资|财报/],['research','学术与研究',/论文|学术|研究|ICLR|ICML|NeurIPS|基准|评测|benchmark/i]];
 const stories=rules.map(([id,name,pattern])=>{const row=candidates.find(n=>!used.has(storyKey(n))&&pattern.test(n.displayTitle+' '+(n.summary||'')));if(row)used.add(storyKey(row));return {id,name,item:row?presentNews(row,newsConfig):null};});
 const valuations=publicValuations(snapshot,config.valuations,at),lastMarket=valuations.listed.points.filter(p=>p.usd!=null).at(-1);
 const result={locations,companyCount:companies.items.length,companyScope:'本站收录的代表性公司，非全球公司总数',year:config.year,conferences,marketCap:lastMarket?.usd??null,marketScope:config.valuations?.listedScope||config.metrics.scope,valuationSeries:[],valuations,stories,meta:{month:landscapeMonth(at),scheduled:Boolean(status?.scheduled),running:Boolean(status?.running),hasError:Boolean(snapshot.readError||status?.lastError),lastCompletedAt:snapshot.landscapeRefresh?.lastCompletedAt||null}};
 return {...result,revision:hash(result)};
}

import {request} from './api-client.js';import {clientId} from './client-id.js';
export function visibleFraction(rect,width,height){const area=rect.width*rect.height;if(!area)return 0;return Math.max(0,Math.min(rect.right,width)-Math.max(rect.left,0))*Math.max(0,Math.min(rect.bottom,height)-Math.max(rect.top,0))/area;}
function anonymousId(){
 try{const old=JSON.parse(localStorage.getItem('mijie.discovery-anonymous')||'null');if(old?.expires>Date.now())return old.id;const id=clientId();localStorage.setItem('mijie.discovery-anonymous',JSON.stringify({id,expires:Date.now()+86400000}));return id;}catch{return clientId();}
}
export function mountDiscoveryEvents(root,c){
 const anon=anonymousId(),timers=new Set(),seen=new Set(),view=c.route.view;
 const send=(type,objectType,objectId,extra={})=>request('/api/events',{method:'POST',body:JSON.stringify({type,objectType,objectId,anonymousId:anon,requestId:clientId(),source:view,ruleVersion:'discovery-v1',...extra})}).catch(()=>{});
 const elements=[...root.querySelectorAll('[data-news-id],[data-discovery-id]')];
 const visibleTimers=new Map();
 const observer=globalThis.IntersectionObserver?new IntersectionObserver(entries=>{for(const entry of entries){const el=entry.target;if(!entry.isIntersecting||entry.intersectionRatio<.5){const old=visibleTimers.get(el);clearTimeout(old);timers.delete(old);visibleTimers.delete(el);continue;}if(seen.has(el)||visibleTimers.has(el))continue;const timer=setTimeout(()=>{timers.delete(timer);visibleTimers.delete(el);if(seen.has(el)||!el.isConnected||document.visibilityState!=='visible'||visibleFraction(el.getBoundingClientRect(),innerWidth,innerHeight)<.5)return;seen.add(el);send('exposure',el.dataset.objectType||'news',el.dataset.discoveryId||el.dataset.newsId,{position:elements.indexOf(el)});},600);visibleTimers.set(el,timer);timers.add(timer);}},{threshold:.5}):null;
 elements.forEach(el=>observer?.observe(el));
 const visibility=()=>{for(const timer of visibleTimers.values()){clearTimeout(timer);timers.delete(timer);}visibleTimers.clear();if(document.visibilityState==='visible')elements.filter(el=>!seen.has(el)).forEach(el=>{observer?.unobserve(el);observer?.observe(el);});};document.addEventListener('visibilitychange',visibility);
 const clicked=e=>{const el=e.target.closest('[data-news-id],[data-discovery-id]');if(el&&e.target.closest('a'))send('click',el.dataset.objectType||'news',el.dataset.discoveryId||el.dataset.newsId,{position:elements.indexOf(el)});};root.addEventListener('click',clicked);
 if(['article','post'].includes(view)){const timer=setTimeout(()=>{if(document.visibilityState==='visible')send('read',view==='post'?'post':'news',c.contentId||c.route.id,{requestId:'read:'+anon+':'+(c.contentId||c.route.id)+':'+Math.floor(Date.now()/1800000)});},10000);timers.add(timer);}
 if(c.route.q&&['info','search','community'].includes(view)&&(view!=='search'||c.searchComplete)){const count=['search','community'].includes(view)?c.searchTotal:c.newsTotal;if(Number.isFinite(count)){send('query','search','all',{queryLength:c.route.q.length,resultCount:count});if(!count)send('zero_result','search','all',{queryLength:c.route.q.length,resultCount:0});}}
 return ()=>{document.removeEventListener('visibilitychange',visibility);observer?.disconnect();timers.forEach(clearTimeout);root.removeEventListener('click',clicked);};
}

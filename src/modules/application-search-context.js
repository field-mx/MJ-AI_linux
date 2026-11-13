const fields=['q','industry','task','sourceType','topic','sort','page','limit'];
export function applicationSearchQuery(route={}){return Object.fromEntries(fields.filter(key=>route[key]!==undefined&&route[key]!==null&&route[key]!=='').map(key=>[key,route[key]]));}
export function applicationSearchKey(route={}){
 const query={q:'',industry:'',task:'',sourceType:'',topic:'',sort:'relevance',page:1,limit:15,...applicationSearchQuery(route)};
 return JSON.stringify(Object.entries(query).map(([name,value])=>{let text=String(value).normalize('NFKC').replace(/\s+/gu,' ').trim();if(name==='q')text=text.toLowerCase();else if(['industry','task','sourceType','topic'].includes(name)&&text==='all')text='';else if(['page','limit'].includes(name)&&/^\d+$/.test(text))text=String(Number(text));return[name,text];}));
}
export function applicationSearchRoute(route={},changes={}){return{view:'info',mode:'search',...applicationSearchQuery(route),...changes};}
export function applicationSearchReturn(route={}){
 if(route.returnTo==='info-feed')return{view:'info',channel:route.feedChannel||'recommended',...Object.fromEntries(fields.filter(key=>route['feed'+key[0].toUpperCase()+key.slice(1)]!==undefined).map(key=>[key,route['feed'+key[0].toUpperCase()+key.slice(1)]])),feedResume:'1'};
 if(route.returnTo!=='application-search')return null;
 return applicationSearchRoute(Object.fromEntries(fields.map(key=>[key,route['search'+key[0].toUpperCase()+key.slice(1)]])));
}
export function applicationSearchDetail(item,route={}){
 const target=item.kind==='news'?{view:'article',id:item.id}:{view:'industry',id:item.industryId||item.industryIds?.[0],applicationId:item.id};
 if(!target.id)return null;
 const query=applicationSearchQuery(route);return{...target,returnTo:'application-search',...Object.fromEntries(Object.entries(query).map(([key,value])=>['search'+key[0].toUpperCase()+key.slice(1),value]))};
}

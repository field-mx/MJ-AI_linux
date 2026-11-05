export const publicViews=new Set(['community','post','timeline','search','home','learn','applications','use-ai','info','article','rankings','models','model','compare','industry','market','task','guide','expert','case','examples']);
const views=new Set([...publicViews,'my-posts','post-editor','community-admin','notifications','moderation','metrics','classifications','publish','rooms','orders','order','profile','editorial','provider-edit','trade-admin']);
export function parseRoute(search=''){
 const p=new URLSearchParams(search),r=Object.fromEntries(p);r.view=views.has(r.view)?r.view:'home';
 if(r.view==='market'){delete r.mode;delete r.tab;r.category=r.category||({quick:'quick',expert:'project',all:'all'}[r.lane])||'all';delete r.lane;}
 return r;
}
export function routeUrl(route){const p=new URLSearchParams();for(const [k,v] of Object.entries(route))if(v!==undefined&&v!==null&&v!=='')p.set(k,String(v));return '?'+p.toString();}
export function isPublic(route){return publicViews.has(route.view);}
export function routeSection(route,contentType){
 if(['applications','industry','case'].includes(route.view)||(route.view==='article'&&['tutorial','work'].includes(contentType)))return 'applications';
 if(['learn','info','article','rankings','timeline'].includes(route.view))return 'learn';
 if(['use-ai','models','model','compare','guide','market','task','expert','publish','provider-edit'].includes(route.view))return 'use-ai';
 return null;
}

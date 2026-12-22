export const publicViews=new Set(['learn','works','work','community','post','users','info','article','rankings','models','model','compare','industry','market','task','guide','creator','expert','case','examples']);
const views=new Set([...publicViews,'post-edit','my-posts','my-replies','community-notifications','community-report','community-admin','publish','rooms','friends','orders','order','profile','editorial','provider-edit','trade-admin','admin-console','work-edit','my-works','work-admin','direct-help','my-helps']);
export function parseRoute(search=''){
 const p=new URLSearchParams(search),r=Object.fromEntries(p);r.view=views.has(r.view)?r.view:'learn';
 if(r.view==='work'&&r.mode!=='try')delete r.mode;
 if(r.view==='rooms'&&r.tab==='friends'){r.view='friends';delete r.tab;delete r.room;}
 if(r.view==='learn'&&!['past','present','future'].includes(r.section))r.section='past';
 if(r.view==='market'){delete r.mode;delete r.tab;r.category=r.category||({quick:'quick',expert:'project',all:'all'}[r.lane])||'all';delete r.lane;}
 return r;
}
export function workRoute(work,mode){
 return {view:'work',id:work.workCode||work.id,...(mode==='try'?{mode}:{})};
}
export function routeUrl(route){const p=new URLSearchParams();for(const [k,v] of Object.entries(route))if(v!==undefined&&v!==null&&v!=='')p.set(k,String(v));return '?'+p.toString();}
export function isPublic(route){return publicViews.has(route.view);}

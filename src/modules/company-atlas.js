import {h} from './shared-ui.js';

// Same equirectangular projection as assets/maps/world-land.svg; Antarctica is omitted.
export function atlasPoint(longitude,latitude){return {x:(longitude+180)/360*1000,y:(85-latitude)/145*460};}
export function atlasEntries(data){
 const locations=new Map((data.landscape?.locations||[]).map(p=>[p.companyId,p]));
 return (data.companies?.items||[]).map(company=>({company,location:locations.get(company.id)}));
}
export function filterAtlas(entries,{country='',query=''}={}){
 const words=query.normalize('NFKC').trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
 return entries.filter(({company:c,location:p})=>(!country||p?.country===country)&&words.every(word=>[c.name,c.summary,...(c.features||[]),...(c.products||[]).map(p=>p.name),p?.city,p?.country].join(' ').normalize('NFKC').toLocaleLowerCase().includes(word)));
}
export const hasAtlasPoint=p=>p&&Number.isFinite(p.longitude)&&Number.isFinite(p.latitude)&&Math.abs(p.longitude)<=180&&Math.abs(p.latitude)<=90;
export function atlasGroups(entries,{zoom=1,x=0,y=0,width=1000,height=460}={}){
 const points=entries.filter(row=>hasAtlasPoint(row.location)).map(row=>{const p=atlasPoint(row.location.longitude,row.location.latitude);return {...row,x:p.x*width/1000*zoom+x,y:p.y*width/1000*zoom+y};}).filter(p=>p.x>=-35&&p.x<=width+35&&p.y>=-35&&p.y<=height+35);
 // Connected components keep nearby markers together at each actual screen size.
 const parents=points.map((_,i)=>i),find=i=>parents[i]===i?i:parents[i]=find(parents[i]);
 for(let i=0;i<points.length;i++)for(let j=i+1;j<points.length;j++)if(Math.hypot(points[i].x-points[j].x,points[i].y-points[j].y)<48)parents[find(j)]=find(i);
 const groups=new Map();points.forEach((p,i)=>{const key=find(i);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(p);});
 return [...groups.values()].map(items=>({items,x:items.reduce((n,p)=>n+p.x,0)/items.length,y:items.reduce((n,p)=>n+p.y,0)/items.length}));
}
export function atlasLogo(location,name){return location?.logo?`<img src="assets/portal/logos/${h(location.logo)}.svg" width="24" height="24" alt="" draggable="false">`:`<span class="atlas-wordmark">${h(name.split(' / ')[0])}</span>`;}
export const atlasModelNames=c=>(c.products||[]).filter(p=>p.kind==='model-family').map(p=>p.name).join(' / ');
export function atlasList(entries){return entries.map(({company:c,location:p})=>`<button type="button" class="atlas-list-company" data-learn-company="${h(c.id)}" aria-haspopup="dialog">${atlasLogo(p,c.name)}<span><strong>${h(c.name)}</strong><small>${h(atlasModelNames(c)||'查看模型资料')}</small></span><span class="atlas-list-city">${h(p?.city||'位置待核')}</span></button>`).join('');}
export function renderCompanyAtlas(data){
 const entries=atlasEntries(data),countries=[...new Set(entries.map(row=>row.location?.country).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'zh-CN'));
 return `<section class="learn-atlas company-atlas" aria-label="AI公司世界地图"><div class="atlas-toolbar"><label class="atlas-search"><span class="sr-only">搜索公司或模型</span><input type="search" data-atlas-search placeholder="搜索公司、模型或领域" autocomplete="off"></label><label><span class="sr-only">地图国家或地区</span><select data-atlas-country aria-label="地图国家或地区"><option value="">全部国家与地区</option>${countries.map(country=>`<option value="${h(country)}">${h(country)}</option>`).join('')}</select></label><p data-atlas-count aria-live="polite">${entries.length} 家公司</p></div><div class="learn-map-stage atlas-stage" data-atlas-stage tabindex="0" role="region" aria-label="可缩放拖动的AI公司地图，方向键平移，加减键缩放，0复位"><img class="atlas-land" data-atlas-land src="assets/maps/world-land.svg" alt="Natural Earth 世界陆地轮廓，不含行政边界" draggable="false"><div class="atlas-markers" data-atlas-markers></div><div class="atlas-zoom" aria-label="地图缩放"><button type="button" data-atlas-zoom="in" aria-label="放大地图">+</button><button type="button" data-atlas-zoom="out" aria-label="缩小地图">−</button><button type="button" data-atlas-zoom="reset" aria-label="复位世界地图">⌂</button></div><output class="atlas-scale" data-atlas-scale>1×</output><aside class="learn-map-preview" data-learn-preview hidden></aside><div class="atlas-cluster-panel" data-atlas-cluster-panel hidden></div><p class="atlas-map-error" data-atlas-error hidden>地图底图暂未加载，公司列表仍可浏览。</p></div><p class="learn-fine atlas-caption">拖动地图，点击聚合点展开公司；支持双指缩放、Ctrl + 滚轮及键盘操作。位置为有来源的城市级示意。</p><div class="atlas-results" data-atlas-list>${atlasList(entries)}</div><p class="atlas-empty" data-atlas-empty hidden>没有匹配的公司，试试模型名称或清除筛选。</p><p class="atlas-credit">底图：<a href="https://www.naturalearthdata.com/" target="_blank" rel="noopener noreferrer">Natural Earth</a> · 陆地轮廓，无行政边界 · 收录公司不代表完整市场</p></section>`;
}

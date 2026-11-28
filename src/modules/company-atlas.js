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
export function wrapAtlasX(x,period){
 const phase=x%period;
 return phase<0?phase+period:phase||0;
}
export function atlasAnchors(entries,{zoom=1,x=0,y=0,width,height}){
 return entries.filter(row=>hasAtlasPoint(row.location)).map(row=>{
  const point=atlasPoint(row.location.longitude,row.location.latitude);
  return {...row,x:wrapAtlasX(point.x*width/1000*zoom+x,width*zoom),y:point.y*width/1000*zoom+y};
 }).filter(point=>point.x<width&&point.y>=0&&point.y<=height);
}

// Place each marker near its geographic anchor. During selection the active marker
// keeps its resting center and takes priority. Its neighbors look for free space.
export function placeAtlasBubbles(points,{width,height,radius,activeId,base=new Map()}){
 const active=points.find(point=>point.company.id===activeId);
 const ordered=active?[active,...points.filter(point=>point!==active)]:points;
 const placed=[];
 const margin=22;
 const step=radius*2+3;
 const clamp=(value,limit)=>Math.max(margin,Math.min(limit-margin,value));
 for(const point of ordered){
  const isActive=point===active;
  const r=isActive?20:radius;
  const resting=base.get(point.company.id)||point;
  const start={x:clamp(resting.x,width),y:clamp(resting.y,height)};
  const free=({x,y})=>placed.every(p=>(p.x-x)**2+(p.y-y)**2>=(p.r+r+2)**2);
  const valid=({x,y})=>x>=margin&&x<=width-margin&&y>=margin&&y<=height-margin;
  let position=free(start)?start:null;
  for(let ring=1;!position&&ring<=Math.ceil(Math.hypot(width,height)/step);ring++){
   const count=ring*8;
   for(let i=0;i<count;i++){
    const angle=-Math.PI/2+2*Math.PI*i/count;
    const candidate={x:start.x+Math.cos(angle)*step*ring,y:start.y+Math.sin(angle)*step*ring};
    if(valid(candidate)&&free(candidate)){position=candidate;break;}
   }
  }
  placed.push({...point,...(position||start),r});
 }
 return placed;
}
export function atlasLogo(location,name){
 const asset=location?.logo;
 const filename=asset?.endsWith('.png')?asset:asset+'.svg';
 return asset
  ?`<img src="assets/portal/logos/${h(filename)}" width="24" height="24" loading="lazy" decoding="async" alt="" draggable="false">`
  :`<span class="atlas-wordmark" aria-hidden="true">${h(location?.companyId==='physical-intelligence'?'π':[...name][0]||'·')}</span>`;
}
export const atlasModelNames=c=>(c.products||[]).filter(p=>p.kind==='model-family').map(p=>p.name).join(' / ');
export function atlasList(entries){return entries.map(({company:c,location:p})=>`<button type="button" class="atlas-list-company" data-learn-company="${h(c.id)}" aria-haspopup="dialog">${atlasLogo(p,c.name)}<span><strong>${h(c.name)}</strong><small>${h(atlasModelNames(c)||'查看模型资料')}</small></span><span class="atlas-list-city">${h(p?.city||'位置待核')}</span></button>`).join('');}
export function renderCompanyAtlas(data){
 const entries=atlasEntries(data),countries=[...new Set(entries.map(row=>row.location?.country).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'zh-CN'));
 return `<section class="learn-atlas company-atlas" aria-label="AI公司世界地图"><div class="atlas-toolbar"><label class="atlas-search"><span class="sr-only">搜索公司或模型</span><input type="search" data-atlas-search placeholder="搜索公司、模型或领域" autocomplete="off"></label><label><span class="sr-only">地图国家或地区</span><select data-atlas-country aria-label="地图国家或地区"><option value="">全部国家与地区</option>${countries.map(country=>`<option value="${h(country)}">${h(country)}</option>`).join('')}</select></label><p data-atlas-count aria-live="polite">${entries.length} 家公司</p></div><div class="learn-map-stage atlas-stage" data-atlas-stage tabindex="0" role="region" aria-label="可循环横向拖动的AI公司地图，方向键平移，加减键缩放，0复位"><img class="atlas-land" data-atlas-land src="assets/maps/world-land.svg" alt="Natural Earth 世界陆地轮廓，不含行政边界" loading="lazy" decoding="async" draggable="false"><img class="atlas-land" data-atlas-land src="assets/maps/world-land.svg" alt="" aria-hidden="true" loading="lazy" decoding="async" draggable="false"><svg class="atlas-leaders" data-atlas-leaders aria-hidden="true"></svg><div class="atlas-markers" data-atlas-markers></div><div class="atlas-zoom" aria-label="地图缩放"><button type="button" data-atlas-zoom="in" aria-label="放大地图">+</button><button type="button" data-atlas-zoom="out" aria-label="缩小地图">−</button><button type="button" data-atlas-zoom="reset" aria-label="复位世界地图">⌂</button></div><output class="atlas-scale" data-atlas-scale>1×</output><p class="atlas-map-error" data-atlas-error hidden>地图底图暂未加载，公司列表仍可浏览。</p></div><p class="learn-fine atlas-caption">地图可左右循环拖动。悬停看标识，点击展开公司简介。密集标记稍作错开，细线指向城市位置。</p><div class="atlas-results" data-atlas-list>${atlasList(entries)}</div><p class="atlas-empty" data-atlas-empty hidden>没有匹配的公司，试试模型名称或清除筛选。</p><p class="atlas-credit">底图：<a href="https://www.naturalearthdata.com/" target="_blank" rel="noopener noreferrer">Natural Earth</a> · 陆地轮廓，无行政边界 · 收录公司不代表完整市场</p></section>`;
}

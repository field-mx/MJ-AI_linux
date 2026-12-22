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
export const limitAtlasZoom=zoom=>Math.max(1,Math.min(10,zoom));

// Consume the normal part of a wheel step first. Beyond the limit, each
// additional step uses a fraction of the remaining 4% of elastic travel.
export function atlasWheelZoom(zoom,pixels){
 const step=Math.max(-.4,Math.min(.4,-pixels*.002));
 const direction=Math.sign(step),edge=direction>0?10:1;
 const travel=Math.max(0,direction*Math.log(edge/zoom));
 if(Math.abs(step)<=travel)return zoom*Math.exp(step);
 const excess=Math.max(0,direction*(zoom-edge));
 const remaining=edge*.04-excess;
 return edge+direction*(excess+remaining*(1-Math.exp(travel-Math.abs(step))));
}

export function atlasRadius(width){
 if(width<280)return 9;
 if(width<320)return 10;
 if(width<540)return 11;
 return width<820?13:14;
}

export function atlasAnchors(entries,{zoom=1,x=0,y=0,width,height}){
 return entries.filter(row=>hasAtlasPoint(row.location)).map(row=>{
  const point=atlasPoint(row.location.longitude,row.location.latitude);
  return {...row,x:wrapAtlasX(point.x*width/1000*zoom+x,width*zoom),y:point.y*width/1000*zoom+y};
 }).filter(point=>point.x<width&&point.y>=0&&point.y<=height);
}

function fitsAtlas({x,y},margin,{width,height,controls=[]}){
 return x>=margin&&x<=width-margin&&y>=margin&&y<=height-margin&&
  controls.every(box=>x<=box.left-margin||x>=box.right+margin||y<=box.top-margin||y>=box.bottom+margin);
}

export function stretchAtlasPoint(point,pivot,stretch){
 if(!stretch)return point;
 return {...point,x:point.x+(point.x-pivot.x)*stretch,y:point.y+(point.y-pivot.y)*stretch};
}

// Keep the boundary layout throughout a rebound. Shorten the group's movement
// only if an edge or control would cover a marker. The 2px gaps absorb 4% shrink.
export function stretchAtlasBubbles(placed,size,{pivot,stretch=0}={}){
 if(!stretch)return placed;
 const fits=factor=>placed.every(p=>fitsAtlas(stretchAtlasPoint(p,pivot,stretch*factor),p.r+1,size));
 let factor=1;
 if(!fits(1)){
  let low=0,high=1;
  for(let i=0;i<8;i++){
   const mid=(low+high)/2;
   if(fits(mid))low=mid;
   else high=mid;
  }
  factor=low;
 }
 return placed.map(p=>stretchAtlasPoint(p,pivot,stretch*factor));
}

// Place each marker near its geographic anchor. During selection the active marker
// keeps its resting center and takes priority. Its neighbors look for free space.
export function placeAtlasBubbles(points,{width,height,radius,activeId,base=new Map(),controls=[]}){
 const active=points.find(point=>point.company.id===activeId);
 const ordered=active?[active,...points.filter(point=>point!==active)]:points;
 const placed=[];
 const margin=22;
 const step=radius*2+3;
 const clamp=(value,limit)=>Math.max(margin,Math.min(limit-margin,value));
 const valid=point=>fitsAtlas(point,margin,{width,height,controls});
 for(const point of ordered){
  const isActive=point===active;
  const r=isActive?20:radius;
  const resting=base.get(point.company.id)||point;
  const start={x:clamp(resting.x,width),y:clamp(resting.y,height)};
  const free=({x,y})=>placed.every(p=>(p.x-x)**2+(p.y-y)**2>=(p.r+r+2)**2);
  let position=valid(start)&&free(start)?start:null;
  for(let ring=1;!position&&ring<=Math.ceil(Math.hypot(width,height)/step);ring++){
   const count=ring*12;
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
  ?`<img src="assets/portal/logos/${h(filename)}" class="atlas-logo" width="24" height="24" loading="lazy" decoding="async" alt="" draggable="false">`
  :`<span class="atlas-wordmark" aria-hidden="true">${h(location?.companyId==='physical-intelligence'?'π':[...name][0]||'·')}</span>`;
}
export const atlasModelNames=c=>(c.products||[]).filter(p=>p.kind==='model-family').map(p=>p.name).join(' / ');
export function atlasList(entries){return entries.map(({company:c,location:p})=>`<button type="button" class="atlas-list-company" data-learn-company="${h(c.id)}" aria-haspopup="dialog">${atlasLogo(p,c.name)}<span><strong>${h(c.name)}</strong><small>${h(atlasModelNames(c)||'查看模型资料')}</small></span><span class="atlas-list-city">${h(p?.city||'位置待核')}</span></button>`).join('');}
export function renderCompanyAtlas(data){
 const entries=atlasEntries(data),countries=[...new Set(entries.map(row=>row.location?.country).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'zh-CN'));
 const extraLand='<img class="atlas-land" data-atlas-land src="assets/maps/world-land.svg" alt="" aria-hidden="true" loading="lazy" decoding="async" draggable="false">';
 return `<section class="learn-atlas company-atlas" aria-label="AI公司世界地图"><div class="atlas-toolbar"><label class="atlas-search"><span class="sr-only">搜索公司或模型</span><input type="search" data-atlas-search placeholder="搜索公司、模型或领域" autocomplete="off"></label><label><span class="sr-only">地图国家或地区</span><select data-atlas-country aria-label="地图国家或地区"><option value="">全部国家与地区</option>${countries.map(country=>`<option value="${h(country)}">${h(country)}</option>`).join('')}</select></label><p data-atlas-count aria-live="polite">${entries.length} 家公司</p></div><div class="learn-map-stage atlas-stage" data-atlas-stage tabindex="0" role="region" aria-label="AI 公司地图，可横向循环拖动，滚轮缩放。方向键平移，加减键缩放，0 复位。"><img class="atlas-land" data-atlas-land src="assets/maps/world-land.svg" alt="Natural Earth 世界陆地轮廓，不含行政边界" loading="lazy" decoding="async" draggable="false">${extraLand.repeat(2)}<svg class="atlas-leaders" data-atlas-leaders aria-hidden="true"></svg><div class="atlas-markers" data-atlas-markers></div><div class="atlas-zoom" aria-label="地图缩放"><button type="button" data-atlas-zoom="in" aria-label="放大地图">+</button><button type="button" data-atlas-zoom="out" aria-label="缩小地图">−</button><button type="button" data-atlas-zoom="reset" aria-label="复位世界地图">⌂</button></div><output class="atlas-scale" data-atlas-scale>1×</output><p class="atlas-map-error" data-atlas-error hidden>地图底图暂未加载，公司列表仍可浏览。</p></div><p class="learn-fine atlas-caption">滚动鼠标滚轮缩放地图，左右拖动可循环浏览。悬停放大标识，点击查看公司简介。细线指向所在城市。</p><div class="atlas-results" data-atlas-list>${atlasList(entries)}</div><p class="atlas-empty" data-atlas-empty hidden>没有匹配的公司，试试模型名称或清除筛选。</p><p class="atlas-credit">底图：<a href="https://www.naturalearthdata.com/" target="_blank" rel="noopener noreferrer">Natural Earth</a> · 陆地轮廓，无行政边界 · 收录公司`;
}

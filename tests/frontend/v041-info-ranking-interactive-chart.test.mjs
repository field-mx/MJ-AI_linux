import test from 'node:test';
import assert from 'node:assert/strict';
import {mountInfoRankingInteraction} from '../../src/modules/info-ranking-interaction.js';
import {renderInfoRankingPreview,observeInfoRankingChart} from '../../src/modules/info-ranking-preview.js';
import {showRankingPointDetails} from '../../src/modules/ranking-point-details.js';

const source={id:'aa-public-page',name:'AA'};
const row=(modelId,creatorName,taskCost,score)=>({modelId,sourceModelName:'Model '+modelId,creatorName,score,taskCost,releasedAt:'2026-01-09',outputTokensPerSecond:96});
const snapshot={sourceId:source.id,id:'day-1',metricName:'Index',entries:[row('one','OpenAI',1.025,74.2),row('two','Google',1.025,74.2),row('three','OpenAI',0,70)]};
const dashboard=(data=snapshot)=>({boards:[{source,snapshot:data}]});

test('the info chart keeps navigation in the heading and shares a precise, actionable dot for equal coordinates',()=>{
 const html=renderInfoRankingPreview(dashboard(),{view:'info',q:'models'});
 assert.match(html,/<article class="info-ranking-panel" data-info-ranking-chart="landscape">\s*<a data-route data-info-ranking-entry[^>]*href="\?view=rankings[^"]*feedQ=models/);
 assert.match(html,/<\/h3><\/a>\s*<div class="info-ranking-graphic"><svg class="info-preview-scatter-svg" data-ranking-scatter/);
 assert.equal((html.match(/data-scatter-dot/g)||[]).length,2);
 assert.equal((html.match(/data-point-label-wrap/g)||[]).length,3);
 assert.equal((html.match(/data-action="ranking-point-details"/g)||[]).length,5);
 assert.equal((html.match(/data-point-ids="\[&quot;one&quot;,&quot;two&quot;\]"/g)||[]).length,3);
 assert.match(html,/data-x-label="\$1\.03" data-y-label="74\.20"/);
 assert.match(html,/data-x-label="\$0\.00" data-y-label="70\.00"/);
 assert.match(html,/Model two\s+Google[\s\S]*重合 2 个模型/);
 assert.match(html,/data-crosshair hidden[^>]*>\s*<line data-crosshair-y[^>]*><line data-crosshair-x/);
 assert.equal((html.match(/class="lb-scatter-ring"/g)||[]).length,1);
});

test('the release axis uses the exact day and escapes text, ids and maker names in the interactive markup',()=>{
 const hostile=row('a"<bad>','<script>alert(1)</script>',null,71);
 const html=renderInfoRankingPreview(dashboard({...snapshot,entries:[hostile]}));
 assert.match(html,/data-x-label="2026-01-09"/);
 assert.match(html,/发布日期 2026-01-09/);
 assert.match(html,/data-point-label-wrap="a&quot;&lt;bad&gt;"/);
 assert.match(html,/data-maker="&lt;script&gt;/);
 assert.doesNotMatch(html,/<script|<bad>|\sonclick=/i);
});

test('preview details prefer the unfiltered info snapshot, preserve the chart route and require both snapshot keys',()=>{
 const href='?view=rankings&plot=cost&feedQ=models';
 const element={
  dataset:{pointSource:source.id,pointSnapshot:'day-1',pointIds:'["one","two"]'},
  closest:selector=>selector==='[data-info-ranking-chart]'?{querySelector:()=>({getAttribute:()=>href})}:null
 };
 const opened=[];
 const c={infoRankingDashboard:dashboard(),rankingDashboard:{boards:[{visibleSnapshot:{...snapshot,entries:[row('one','other',0,0)]}}]},showDialog:(title,html)=>opened.push({title,html})};
 showRankingPointDetails(element,c);
 assert.equal(opened.length,1);
 assert.match(opened[0].title,/2 个模型/);
 assert.match(opened[0].html,/Model one[\s\S]*OpenAI[\s\S]*74\.20[\s\S]*1\.03[\s\S]*96 token\/s[\s\S]*查看模型详情[\s\S]*Model two/);
 assert.match(opened[0].html,/href="\?view=rankings&amp;plot=cost&amp;feedQ=models">查看完整榜单/);
 for(const overrides of [{pointSource:'other'},{pointSnapshot:'old'},{pointIds:'invalid'},{pointIds:'[]'}]){
  showRankingPointDetails({...element,dataset:{...element.dataset,...overrides}},c);
 }
 assert.equal(opened.length,1);
 element.closest=()=>null;
 showRankingPointDetails(element,c);
 assert.match(opened[1].html,/other/);
 assert.doesNotMatch(opened[1].html,/查看完整榜单|Model two/);
 element.closest=selector=>selector==='[data-purpose-section]'?{}:null;
 c.purposeDashboard={rankings:[{...snapshot,entries:[row('one','Purpose',3,50)]}]};
 showRankingPointDetails(element,c);
 assert.match(opened[2].html,/Purpose/);
});

// A small DOM adapter for the real renderer and delegated event handlers. Each redraw
// replaces the entire SVG and keeps only the original preview EventTarget.
function chartFixture(){
 const doc=new EventTarget(),view=new EventTarget(),preview=new EventTarget(),abort=new AbortController();
 const opened=[],tooltips=new Set(),infoRankingDashboard=dashboard();
 const context={infoRankingDashboard,showDialog:(title,html)=>opened.push({title,html})};
 const graphic={
  querySelector:selector=>selector==='svg'?svg:null,
  set innerHTML(markup){svg=chartNodes(markup);}
 };
 let svg=chartNodes(renderInfoRankingPreview(infoRankingDashboard));
 preview.ownerDocument=doc;
 preview.querySelector=selector=>selector==='.info-ranking-graphic'?graphic:null;
 doc.defaultView=Object.assign(view,{
  innerWidth:420,innerHeight:320,getComputedStyle:()=>({}),
  ResizeObserver:class {
   constructor(callback){this.callback=callback;}
   observe(target){assert.equal(target,graphic);}
   resize(){this.callback([{contentRect:{width:480,height:380}}]);}
  }
 });
 doc.body={append:node=>tooltips.add(node)};
 doc.createElement=tag=>tag==='canvas'?{getContext:()=>null}:{
  style:{},setAttribute(){},offsetWidth:250,offsetHeight:88,remove(){tooltips.delete(this);}
 };
 doc.elementFromPoint=()=>svg;
 const reset=mountInfoRankingInteraction(preview,context,abort.signal);
 const observer=observeInfoRankingChart(preview,infoRankingDashboard,reset);
 function fire(type,target,props={}){
  const event=Object.assign(new Event(type,{cancelable:true}),props);
  Object.defineProperty(event,'target',{value:target});
  (target===doc?doc:preview).dispatchEvent(event);
  return event;
 }
 return {get svg(){return svg;},observer,abort,doc,opened,tooltips,fire};
}

function chartNodes(markup){
 function node(attrs=''){
  const attributes=new Map(Array.from(attrs.matchAll(/([\w-]+)(?:="([^"]*)")?/g),m=>[m[1],m[2]?.replaceAll('&quot;','"')]));
  const dataset={};
  for(const [key,value] of attributes)if(key.startsWith('data-'))dataset[key.slice(5).replace(/-([a-z])/g,(_,ch)=>ch.toUpperCase())]=value;
  const tokens=new Set();
  return {
   dataset,focus(){this.focused=true;},classList:{add:name=>tokens.add(name),remove:name=>tokens.delete(name),contains:name=>tokens.has(name)},
   getAttribute:key=>attributes.get(key),setAttribute:(key,value)=>attributes.set(key,String(value)),
   hasAttribute:key=>attributes.has(key),removeAttribute:key=>attributes.delete(key),
   getBoundingClientRect:()=>({left:365,right:405,top:275,bottom:295,width:40})
  };
 }
 const svg=node(markup.match(/<svg ([^>]+)>/)[1]);
 const items=Array.from(markup.matchAll(/<(?:g|polyline) ([^>]*data-(?:scatter-dot|point-label-wrap|company-line)[^>]*)>/g),m=>node(m[1]));
 const dots=items.filter(el=>el.hasAttribute('data-scatter-dot'));
 const labels=items.filter(el=>el.hasAttribute('data-point-label-wrap'));
 const lines=items.filter(el=>el.hasAttribute('data-company-line'));
 const hair=node('hidden'),horizontal=node(),vertical=node();
 const badge=()=>({...node(),parentNode:node(),previousElementSibling:node()});
 const xBadge=badge(),yBadge=badge();
 const children={'[data-crosshair-y]':horizontal,'[data-crosshair-x]':vertical,'[data-x-badge]':xBadge,'[data-y-badge]':yBadge};
 hair.querySelector=selector=>children[selector];
 svg.querySelector=selector=>selector==='[data-crosshair]'?hair:null;
 svg.querySelectorAll=selector=>({
  '[data-scatter-dot]':dots,'[data-model-highlight]':[...dots,...labels],'[data-company-line]':lines,
  '[data-crosshair] rect':[yBadge.previousElementSibling,xBadge.previousElementSibling],
  '.is-highlighted':items.filter(el=>el.classList.contains('is-highlighted'))
 })[selector]||[];
 svg.viewBox={baseVal:{width:480}};
 svg.getScreenCTM=()=>({a:.6,b:0,c:0,d:.7,e:60,f:35});
 for(const item of [svg,...items])item.closest=selector=>selector==='.info-preview-scatter-svg'?svg:
  selector==='[data-scatter-dot],[data-point-label-wrap]'&&item!==svg?item:null;
 return Object.assign(svg,{dots,labels,lines,hair,horizontal,vertical,xBadge,yBadge});
}

const screenPoint=(dot,dy=0)=>({clientX:60+.6*dot.dataset.pointX,clientY:35+.7*dot.dataset.pointY+dy});
const highlighted=node=>node.classList.contains('is-highlighted');

test('delegation follows the nearest screen coordinate, marks overlaps and maker, and survives a real observer redraw',()=>{
 const {svg,fire,doc,observer,abort,tooltips}=chartFixture();
 const [first,second]=svg.dots,[tip]=tooltips;
 fire('pointermove',second,screenPoint(first,-22));
 assert.ok(svg.classList.contains('has-active-point'));
 assert.deepEqual(svg.dots.map(highlighted),[true,false]);
 assert.deepEqual(svg.labels.map(highlighted),[true,true,false]);
 assert.ok(highlighted(svg.lines[0]));
 assert.equal(svg.hair.hasAttribute('hidden'),false);
 assert.deepEqual([svg.horizontal.getAttribute('y1'),svg.horizontal.getAttribute('y2'),svg.vertical.getAttribute('y2')],Array(3).fill(first.dataset.pointY));
 assert.deepEqual([svg.horizontal.getAttribute('x2'),svg.vertical.getAttribute('x1'),svg.vertical.getAttribute('x2')],Array(3).fill(first.dataset.pointX));
 assert.deepEqual([svg.xBadge.textContent,svg.yBadge.textContent],['$1.03','74.20']);
 assert.equal(tip.hidden,false);
 assert.match(tip.textContent,/Model one[\s\S]*OpenAI[\s\S]*重合 2 个模型/);
 const previous=tip.style.transform;
 fire('pointermove',svg,screenPoint(first,-18));
 assert.notEqual(tip.style.transform,previous);
 fire('focusin',svg.labels[1]);
 assert.equal(highlighted(svg.lines[0]),false);
 assert.match(tip.textContent,/Model two[\s\S]*Google/);
 fire('keydown',doc,{key:'Escape'});
 assert.equal(svg.hair.hasAttribute('hidden'),true);
 assert.ok(tip.hidden&&!svg.classList.contains('has-active-point'));
 fire('pointermove',svg,screenPoint(first,-23));
 assert.ok(tip.hidden);
 fire('pointermove',svg,screenPoint(second));
 assert.equal(svg.xBadge.textContent,'$0.00');
 assert.deepEqual(svg.dots.map(highlighted),[false,true]);
 observer.resize();
 assert.ok(tip.hidden);
 abort.abort();
 assert.equal(tooltips.size,0);
});

test('touch release coordinates override browser-adjusted clicks, keyboard activation and cleanup use the same preview',()=>{
 const f=chartFixture(),{fire,observer,opened,abort}=f;
 const old=f.svg;
 observer.resize();
 const {svg}=f,[first]=svg.dots;
 assert.notEqual(svg,old);
 fire('pointermove',svg,screenPoint(first));
 assert.ok(highlighted(first));
 fire('pointerout',svg);
 assert.equal(highlighted(first),false);
 const tap=distance=>{
  fire('pointerup',svg,{...screenPoint(first,-distance),pointerType:'touch'});
  fire('click',first,{...screenPoint(first,-13),pointerType:'touch',detail:1});
 };
 tap(25);assert.equal(opened.length,0);
 tap(23);assert.equal(opened.length,1);assert.ok(first.focused);
 assert.match(opened[0].html,/Model one[\s\S]*Model two/);
 for(const key of ['Enter',' '])assert.ok(fire('keydown',svg.labels[2],{key}).defaultPrevented);
 assert.equal(opened.length,3);
 assert.match(opened[2].html,/Model three/);
 abort.abort();
 fire('keydown',svg.labels[2],{key:'Enter'});
 fire('pointermove',svg,screenPoint(first));
 assert.equal(opened.length,3);
 assert.ok(!highlighted(first)&&!f.tooltips.size);
});

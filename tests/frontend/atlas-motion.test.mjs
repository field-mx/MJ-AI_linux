import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {mountCompanyAtlas} from '../../src/modules/company-atlas-controls.js';
import {atlasAnchors,atlasRadius,atlasWheelZoom,atlasLogo,placeAtlasBubbles,renderCompanyAtlas,stretchAtlasBubbles,wrapAtlasX} from '../../src/modules/company-atlas.js';
import {sectionSlideDirection} from '../../src/modules/section-navigation.js';

test('a dense atlas gives each company space and holds the active marker at rest',()=>{
 const points=Array.from({length:18},(_,index)=>({company:{id:String(index)},x:85,y:145}));
 const size={width:360,height:340,radius:7};
 const resting=placeAtlasBubbles(points,size);
 const base=new Map(resting.map(marker=>[marker.company.id,marker]));
 const expanded=placeAtlasBubbles(points,{...size,base,activeId:'3'});
 const active=expanded[0],original=base.get('3');
 assert.equal(active.company.id,'3');
 assert.equal(active.x,original.x);
 assert.equal(active.y,original.y);
 assert.equal(active.r,20);
 for(const [index,marker]of expanded.entries()){
  assert.ok(marker.x>=marker.r&&marker.x+marker.r<=size.width);
  assert.ok(marker.y>=marker.r&&marker.y+marker.r<=size.height);
  for(const other of expanded.slice(index+1)){
   assert.ok(Math.hypot(marker.x-other.x,marker.y-other.y)>=marker.r+other.r);
  }
 }
 assert.ok(expanded.slice(1).some(marker=>marker.x!==base.get(marker.company.id).x||marker.y!==base.get(marker.company.id).y));
});

test('top-level sections and community tabs follow their visible order',()=>{
 assert.equal(sectionSlideDirection({view:'learn'},{view:'info'}),1);
 assert.equal(sectionSlideDirection({view:'community'},{view:'learn'}),-1);
 assert.equal(sectionSlideDirection({view:'community'},{view:'market'}),-1);
 assert.equal(sectionSlideDirection({view:'market'},{view:'community'}),1);
 assert.equal(sectionSlideDirection({view:'community',q:'old'},{view:'community',q:'new'}),0);
 assert.equal(sectionSlideDirection({view:'market'},{view:'task'}),0);
});

test('atlas anchors repeat in both directions over the full zoomed world width',()=>{
 const locations=[179.8,-179.8,0].map((longitude,index)=>({
  company:{id:String(index)},location:{longitude,latitude:35},
 }));
 for(const zoom of [1,2.5]){
  const size={width:400,height:460,zoom,y:-40,x:-155};
  const reference=atlasAnchors(locations,size);
  assert.ok(reference.length);
  for(const turns of [-5,-1,1,6]){
   const repeat=atlasAnchors(locations,{...size,x:size.x+turns*size.width*zoom});
   assert.deepEqual(repeat.map(row=>row.company.id),reference.map(row=>row.company.id));
   for(let i=0;i<repeat.length;i++)assert.ok(Math.abs(repeat[i].x-reference[i].x)<1e-8);
   assert.equal(new Set(repeat.map(row=>row.company.id)).size,repeat.length);
  }
 }
 assert.equal(wrapAtlasX(-130,100),70);
 assert.equal(wrapAtlasX(-100,100),0);
 assert.equal(wrapAtlasX(100,100),0);
});

test('wheel resistance diminishes at both limits and reverses immediately',()=>{
 for(const [edge,direction] of [[1,-1],[10,1]]){
  let zoom=edge,last=Infinity;
  for(let i=0;i<40;i++){
   const next=atlasWheelZoom(zoom,-100*direction);
   const step=(next-zoom)*direction;
   assert.ok(step>0&&step<last&&step<edge*.01);
   assert.ok(Math.abs(next-edge)<=edge*.04);
   zoom=next;last=step;
  }
  assert.ok((atlasWheelZoom(zoom,100*direction)-edge)*direction<0);
 }
});

test('real company clusters clear controls and stay together during elastic travel',()=>{
 const {locations}=JSON.parse(readFileSync(new URL('../../config/ai-landscape.json',import.meta.url)));
 const rows=locations.map(location=>({location,company:{id:location.companyId}}));
 for(const [width,height,diameter] of [[288,190,20],[343,218,22],[720,390,26],[1120,570,28]]){
  const controls=[{left:18,right:62,top:height-35,bottom:height-16}];
  if(width>700)controls.push({left:width-61,right:width-15,top:height-154,bottom:height-18});
  const size={width,height,radius:atlasRadius(width),controls};
  assert.equal(size.radius*2,diameter);
  for(let n=0;n<32;n++){
   const points=atlasAnchors(rows,{width,height,x:-70*n,y:(height-width*.46)/2});
   const resting=placeAtlasBubbles(points,size);
   assert.ok(resting.length>20);
   const pivot={x:width*.84,y:height*.93};
   for(const stretch of [-.04,0,.04]){
    const placed=stretchAtlasBubbles(resting,size,{pivot,stretch});
    for(const [i,{x,y,r}] of placed.entries()){
     assert.equal(r,size.radius);
     assert.ok(x>=r&&y>=r&&x+r<=width&&y+r<=height);
     assert.ok(Math.hypot(x-resting[i].x,y-resting[i].y)<=Math.abs(stretch)*Math.hypot(width,height));
     for(const box of controls)assert.ok(x+r<=box.left||x-r>=box.right||y+r<=box.top||y-r>=box.bottom);
     for(const other of placed.slice(i+1))assert.ok(Math.hypot(x-other.x,y-other.y)>=r+other.r);
    }
   }
  }
 }
});

test('company marks have a light backing and readable initials across themes',()=>{
 const css=readFileSync(new URL('../../src/styles/company-atlas.css',import.meta.url),'utf8');
 assert.match(atlasLogo({logo:'openai'},'OpenAI'),/openai\.svg" class="atlas-logo"/);
 assert.match(atlasLogo({},'Writer'),/class="atlas-wordmark".*>W</);
 assert.match(css,/\.atlas-bubble,\s*\.atlas-list-company>:is\(\.atlas-logo,\.atlas-wordmark\),\s*\.marker-card-logo:has\([^}]+background:#fff;color:#17291f/);
 assert.doesNotMatch(css,/filter:\s*invert/);
});

test('plain wheel stays local, preserves the hovered marker and releases without momentum',t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 t.mock.method(performance,'now',()=>0);
 let frame,reduced=false;
 const pins=new Map();
 const globals={
  document:{createElement:()=>({
   dataset:{},classList:{toggle(name,on){this[name]=on;}},style:{setProperty(){}},setAttribute(){},
   closest(selector){return selector==='[data-atlas-stage]'?stage:this;},
   remove(){pins.delete(this.dataset.learnCompany);}
  })},
  ResizeObserver:class{observe(){}disconnect(){}},
  matchMedia:query=>({get matches(){return query.includes('reduced-motion')?reduced:true;}}),
  requestAnimationFrame:callback=>{frame=callback;return 1;},
  cancelAnimationFrame:()=>{frame=null;}
 };
 for(const [key,value]of Object.entries(globals)){
  const original=Object.getOwnPropertyDescriptor(globalThis,key);
  t.after(()=>{if(original)Object.defineProperty(globalThis,key,original);else delete globalThis[key];});
  globalThis[key]=value;
 }
 const width=360,height=220,land=Array.from({length:3},()=>({style:{}}));
 const props={},listeners={};
 const stage={
  isConnected:true,clientWidth:width,clientHeight:height,classList:{toggle(){}},
  closest:selector=>selector==='[data-atlas-stage]'?stage:null,
  getBoundingClientRect:()=>({left:9,top:38}),
  querySelector:selector=>selector==='[data-atlas-markers]'?{append:pin=>pins.set(pin.dataset.learnCompany,pin)}:{},
  querySelectorAll:selector=>selector==='[data-atlas-land]'?land:[],
  style:{setProperty(key,value){props[key]=parseFloat(value);}}
 };
 const root={
  querySelector:selector=>selector==='[data-atlas-stage]'?stage:{value:''},
  addEventListener:(type,handler,options)=>{listeners[type]=handler;if(type==='wheel')assert.equal(options.passive,false);}
 };
 const api=mountCompanyAtlas(root,()=>({
  companies:{items:[{id:'one',name:'OpenAI'},{id:'two',name:'Two'}]},
  landscape:{locations:[{companyId:'one',latitude:21,longitude:-100},{companyId:'two',latitude:21,longitude:-85}]}
 }));
 const render=(now=0)=>{const callback=frame;frame=null;callback(now);return props['--atlas-world-width']/width;};
 const wheel=(deltaY,target=stage)=>{
  let blocked=false;
  listeners.wheel({target,clientX:89,clientY:138,deltaY,deltaMode:0,preventDefault(){blocked=true;}});
  return blocked;
 };
 const reset=()=>listeners.keydown({target:stage,key:'0',preventDefault(){}});
 assert.equal(render(),1);
 assert.equal(wheel(100,{closest:()=>null}),false);
 const first=pins.get('one'),second=pins.get('two');
 listeners.pointerover({target:first});
 assert.equal(first.classList['is-expanded'],true);
 assert.equal(wheel(-120,first),true);
 const zoom=render();
 assert.ok(zoom>1);
 const [x,y]=land[0].style.transform.match(/-?[\d.]+/g).map(Number);
 assert.ok(Math.abs(x+80*zoom-80)<1e-6);
 assert.ok(Math.abs(y+(100-(height-width*.46)/2)*zoom-100)<1e-6);
 for(let i=0;i<8;i++){
  assert.equal(first.classList['is-expanded'],true);
  wheel(-120,first);render();
 }
 listeners.pointerout({target:first,relatedTarget:second});
 listeners.pointerover({target:second});
 assert.equal(first.classList['is-expanded'],false);
 assert.equal(second.classList['is-expanded'],false);
 for(let i=0;i<20;i++)wheel(-120);
 const high=render();
 assert.ok(high>10&&high<=10.4);
 assert.equal(props['--atlas-bubble-size'],22);
 t.mock.timers.tick(90);
 assert.equal(frame,null);
 t.mock.timers.tick(10);
 const returning=render(80);
 assert.ok(returning>10&&returning<high);
 assert.equal(render(240),10);
 listeners.pointerover({target:second});
 assert.equal(second.classList['is-expanded'],true);
 for(let i=0;i<3;i++)listeners.keydown({target:stage,key:'ArrowLeft',preventDefault(){}});
 render();
 assert.equal(pins.has('two'),false);
 reset();render();
 assert.equal(pins.get('two').classList['is-expanded'],false);
 wheel(120);
 const low=render();
 assert.ok(low>=.96&&low<1);
 assert.equal(props['--atlas-bubble-size'],22);
 assert.ok(parseFloat(land[2].style.transform.slice(10))+width*low>=width);
 t.mock.timers.tick(100);
 assert.ok(render(60)>low);
 wheel(-120);
 assert.ok(render()>1);
 reset();
 assert.equal(render(),1);
 t.mock.timers.tick(400);
 assert.equal(frame,null);
 reduced=true;
 wheel(120);
 assert.equal(render(),1);
 api.destroy();
 t.mock.timers.tick(400);
 assert.equal(frame,null);
 assert.equal((renderCompanyAtlas({}).match(/data-atlas-land/g)||[]).length,3);
});

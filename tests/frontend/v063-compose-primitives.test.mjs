import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {showToast,bindDropzone,bindSortableGrid,reorderItems,mountDayPicker,animateNumber,showFieldHint,isComposeView}
  from '../../src/modules/compose-primitives.js';

// Small native-like event fixture, with controllable animation frames and viewport bounds.
function fixture(){
 const frames=new Map();
 const listeners=()=>({
  handlers:new Map(),
  addEventListener(key,fn,{signal}={}){
   const list=this.handlers.get(key)||[];
   list.push({fn,signal});this.handlers.set(key,list);
  },
  emit(key,options={}){
   const e={target:this,preventDefault(){this.defaultPrevented=true;},stopPropagation(){},...options};
   for(const {fn,signal} of this.handlers.get(key)||[])if(!signal?.aborted)fn(e);
   return e;
  }
 });
 let counter=0;
 const view={...listeners(),innerWidth:1200,innerHeight:780,reduced:true,
  matchMedia(){return {matches:this.reduced};},setTimeout,clearTimeout,
  requestAnimationFrame(fn){frames.set(++counter,fn);return counter;},cancelAnimationFrame(id){frames.delete(id);},
  step(t){for(const [id,fn] of Array.from(frames)){frames.delete(id);fn(t);}},
  MutationObserver:class{observe(){}disconnect(){}}
 };
 const doc={...listeners(),defaultView:view,createElementNS:(_,tag)=>doc.createElement(tag)};
 function element(tag='div'){
  const attrs=new Map();
  return {...listeners(),ownerDocument:doc,tag,children:[],dataset:{},isConnected:true,
   style:{removeProperty(key){delete this[key];}},textContent:'',classList:{add(){},remove(){}},
   setAttribute(k,v){attrs.set(k,String(v));},getAttribute(k){return attrs.get(k)??null;},removeAttribute(k){attrs.delete(k);},
   get firstElementChild(){return this.children[0];},
   get nextSibling(){return this.parentElement.children[this.parentElement.children.indexOf(this)+1]||null;},
   get offsetLeft(){return this.parentElement?.children.indexOf(this)*80||0;},offsetTop:0,
   append(...items){for(const item of items){item.parentElement=this;this.children.push(item);}},
   after(item){doc.body.append(item);},remove(){if(this.parentElement){this.parentElement.children.splice(this.parentElement.children.indexOf(this),1);this.parentElement=null;}},
   insertBefore(item,before){item.remove();item.parentElement=this;this.children.splice(before?this.children.indexOf(before):this.children.length,0,item);},
   replaceChildren(...items){this.children=[];this.append(...items);},focus(){doc.activeElement=this;},
   showModal(){this.open=true;},close(){this.open=false;},
   matches(selector){return selector.split(',').includes(this.tag)||selector==='[data-sort-cover]'&&'sortCover'in this.dataset||
    selector==='[data-sort-remove]'&&'sortRemove'in this.dataset||selector==='[tabindex="0"]'&&this.tabIndex===0||
    selector==='[data-day]'&&Boolean(this.dataset.day);},
   closest(selector){return this.matches(selector)?this:this.parentElement?.closest(selector)||null;},
   querySelector(selector){for(const item of this.children){if(item.matches(selector))return item;const hit=item.querySelector(selector);if(hit)return hit;}return null;},
   getBoundingClientRect(){const left=this.offsetLeft;return {width:80,height:80,left,right:left+80,top:0,bottom:80};},
   setPointerCapture(id){this.pointer=id;},hasPointerCapture(id){return this.pointer===id;},releasePointerCapture(){this.pointer=null;}
  };
 }
 doc.createElement=element;doc.body=element('body');
 return {doc,view,element,frames};
}

test('sortable grid moves the cover, restores cancelled pointer drags, supports keys and disconnects',()=>{
 const {element}=fixture(),grid=element(),moves=[];
 const items=['a','b','c'].map(id=>Object.assign(element('figure'),{id}));
 grid.append(...items);
 const cleanup=bindSortableGrid(grid,{itemSelector:'figure',onReorder:(from,to)=>moves.push([from,to])});
 const order=()=>grid.children.map(x=>x.id);
 const down=()=>grid.emit('pointerdown',{pointerId:5,button:0,target:items[0],clientX:20,clientY:20});
 down();grid.emit('pointermove',{pointerId:5,clientX:180,clientY:20});
 assert.deepEqual(order(),['b','c','a']);
 assert.match(items[0].style.transform,/scale\(1\.04\)/);
 grid.emit('pointercancel',{pointerId:5});
 assert.deepEqual(order(),['a','b','c']);assert.deepEqual(moves,[]);
 down();grid.emit('pointermove',{pointerId:5,clientX:180,clientY:20});grid.emit('pointerup',{pointerId:5});
 assert.deepEqual(order(),reorderItems(['a','b','c'],0,2));
 assert.equal(items[1].querySelector('[data-sort-cover]').textContent,'封面');
 grid.emit('keydown',{key:'ArrowLeft',target:items[0],altKey:true});
 assert.deepEqual(order(),['b','a','c']);assert.deepEqual(moves,[[0,2],[2,1]]);
 cleanup();grid.emit('keydown',{key:'ArrowLeft',target:items[0],altKey:true});
 assert.deepEqual(order(),['b','a','c']);
 assert.equal(grid.querySelector('[data-sort-cover]'),null);
});

test('deleting the first or last tile leaves keyboard focus on its nearest neighbor',()=>{
 const {doc,element}=fixture(),grid=element();
 grid.append(element('figure'),element('figure'),element('figure'));
 const cleanup=bindSortableGrid(grid,{itemSelector:'figure',onReorder(){},onRemove:i=>grid.children[i].remove()});
 for(const index of [0,1]){
  const remove=grid.children[index].querySelector('[data-sort-remove]');
  remove.focus();grid.emit('click',{target:remove});
  assert.equal(doc.activeElement,grid.firstElementChild);
  assert.equal(grid.firstElementChild.querySelector('[data-sort-cover]').textContent,'封面');
 }
 cleanup();
});

test('day picker validates real local days, flips at edges, uses mobile sheet and restores focus',()=>{
 const {doc,view,element}=fixture(),trigger=element('button'),values=[];
 trigger.getBoundingClientRect=()=>({top:730,left:1170,bottom:765});
 const picker=mountDayPicker(trigger,{value:'2028-02-28',minDate:'2028-02-28',onSelect:d=>values.push(d)});
 trigger.emit('click');
 const dialog=doc.body.firstElementChild;
 assert.ok(dialog.open);assert.equal(dialog.style.left,'1108px');assert.equal(dialog.style.top,'642px');
 assert.equal(doc.activeElement.dataset.day,'2028-02-28');
 assert.equal(picker.select('2028-02-27'),false);assert.equal(picker.select('2028-02-30'),false);
 dialog.emit('keydown',{target:doc.activeElement,key:'ArrowRight'});
 assert.equal(doc.activeElement.dataset.day,'2028-02-29');
 dialog.emit('click',{target:doc.activeElement});
 assert.deepEqual(values,['2028-02-29']);assert.equal(doc.activeElement,trigger);
 assert.equal(trigger.getAttribute('aria-expanded'),'false');
 view.innerWidth=375;picker.open();
 const sheet=doc.body.firstElementChild;
 assert.equal(sheet.dataset.sheet,'1');
 sheet.emit('keydown',{target:doc.activeElement,key:'PageDown'});
 assert.equal(doc.activeElement.dataset.day,'2028-03-29');
 sheet.emit('keydown',{key:'Escape'});assert.equal(sheet.open,false);
 assert.deepEqual(values,['2028-02-29']);
 picker();trigger.emit('click');assert.equal(doc.body.children.length,0);
});

test('number animation ends at the exact value, cancels on navigation, and respects reduced motion',()=>{
 const {element,frames,view}=fixture(),counter=element();
 animateNumber(counter,123.45);assert.equal(counter.textContent,'123.45');assert.equal(frames.size,0);
 view.reduced=false;
 animateNumber(counter,300,{duration:200});
 view.step(100);view.step(200);
 assert.ok(Number(counter.textContent)>123.45&&Number(counter.textContent)<300);
 view.step(300);assert.equal(counter.textContent,'300');assert.equal(frames.size,0);
 const controller=new AbortController();
 animateNumber(counter,800,{signal:controller.signal});controller.abort();assert.equal(frames.size,0);
});

test('toast stack caps at three, updates in place, supports a single action and renders text safely',()=>{
 const {element}=fixture(),stack=element();let calls=0;
 for(let i=0;i<3;i++)showToast(String(i),{stack,duration:0});
 const handle=showToast('上传中',{stack,type:'loading',duration:0});
 assert.equal(stack.children.length,3);
 assert.equal(stack.children[0].children[1].textContent,'1');
 const current=stack.children[2];assert.equal(current.dataset.kind,'loading');
 handle.update('<img onerror=alert(1)>',{type:'warning',action:{label:'撤回',onClick:()=>calls++}});
 assert.equal(current.getAttribute('role'),'alert');assert.equal(current.children[1].textContent,'<img onerror=alert(1)>');
 current.children[2].emit('click');assert.equal(calls,1);assert.equal(stack.children.length,2);
});

test('focused undo or close cannot re-enter toast removal or cancel the exit timer',()=>{
 const {view,element}=fixture(),stack=element();
 for(const reduced of [true,false])for(const index of [2,3]){
  let timer,removed=0;
  view.reduced=reduced;
  view.setTimeout=fn=>{timer=fn;return 1;};
  view.clearTimeout=()=>{timer=null;};
  showToast('草稿已保存',{stack,duration:0,action:{label:'撤回',onClick(){}}});
  const item=stack.firstElementChild,remove=item.remove.bind(item);
  item.remove=()=>{
   assert.equal(++removed,1);
   item.emit('focusout');remove();
  };
  item.children[index].focus();
  item.children[index].emit('click');
  if(!reduced){
   item.emit('pointerleave');item.emit('focusout');
   assert.equal(removed,0);timer();
  }
  assert.equal(removed,1);
  assert.equal(stack.children.length,0);
 }
 const css=readFileSync(new URL('../../src/styles/toast.css',import.meta.url),'utf8');
 assert.match(css,/#toast-stack \.compose-toast:last-child \{ z-index:3; \}/);
 assert.match(css,/#toast-stack \.compose-toast:nth-last-child\(2\) \{ z-index:2; \}/);
});

test('dropzone supports paste, drag progress and cleanup without intercepting plain paste',async()=>{
 const {element,doc}=fixture(),zone=element(),calls=[];
 let done;
 const cleanup=bindDropzone(zone,{acceptPaste:true,onFiles(files,progress){
  calls.push(files);progress(40);return new Promise(resolve=>{done=resolve;});
 }});
 zone.emit('dragenter');assert.equal(zone.dataset.dragging,'1');
 const file={type:'image/png'};
 zone.emit('drop',{dataTransfer:{files:[file]}});
 assert.equal(zone.querySelector('progress').value,40);assert.equal(zone.getAttribute('aria-busy'),'true');
 done();await Promise.resolve();assert.equal(zone.getAttribute('aria-busy'),null);
 assert.equal(doc.emit('paste',{clipboardData:{files:[]}}).defaultPrevented,undefined);
 assert.equal(doc.emit('paste',{clipboardData:{files:[file]}}).defaultPrevented,true);
 done();await Promise.resolve();cleanup();
 assert.equal(zone.children.length,0);doc.emit('paste',{clipboardData:{files:[file]}});
 assert.deepEqual(calls,[[file],[file]]);
});

test('field hints restore existing descriptions on input or navigation',()=>{
 const {element,doc}=fixture(),input=element('input'),controller=new AbortController();
 input.setAttribute('aria-describedby','help');
 showFieldHint(input,'<script>bad</script>',{duration:0,signal:controller.signal});
 assert.match(input.getAttribute('aria-describedby'),/^help compose-hint-/);
 assert.equal(doc.body.firstElementChild.textContent,'<script>bad</script>');
 input.emit('input');assert.equal(input.getAttribute('aria-describedby'),'help');
 showFieldHint(input,'重试',{duration:0,signal:controller.signal});controller.abort();
 assert.equal(doc.body.children.length,0);
});

test('a budget hint leaves the whole choice row clear and describes the actual input',()=>{
 const {element,view,doc}=fixture(),row=element('div'),input=element('input');
 view.innerWidth=375;
 row.getBoundingClientRect=()=>({top:300,bottom:420,left:28,right:347});
 const legend=element('legend');
 legend.getBoundingClientRect=()=>({right:60});
 showFieldHint(input,'金额有误',{anchor:row,preferAbove:true,avoid:legend,duration:0});
 const hint=doc.body.firstElementChild;
 assert.equal(input.getAttribute('aria-describedby'),hint.id);
 assert.equal(hint.style.top,'212px');
 assert.equal(hint.style.left,'267px');
 assert.equal(hint.style.maxWidth,'277px');
 view.innerWidth=1440;
 row.getBoundingClientRect=()=>({top:300,bottom:342,left:310,right:1130});
 legend.getBoundingClientRect=()=>({right:342});
 view.emit('resize');
 assert.equal(hint.style.left,'352px');
 assert.equal(hint.style.top,'212px');
 view.innerWidth=375;
 legend.getBoundingClientRect=()=>({right:60});
 row.getBoundingClientRect=()=>({top:38,bottom:158,left:28,right:347});
 view.emit('resize');
 assert.equal(hint.style.top,'166px');
 input.emit('input');
 assert.equal(doc.body.children.length,0);
 const css=readFileSync(new URL('../../src/styles/compose.css',import.meta.url),'utf8');
 assert.match(css,/\.compose-hint\s*\{[^}]*pointer-events:\s*none/);
});

test('only authoring routes switch canvas and top bar on width changes',()=>{
 for(const view of ['publish','work-edit','post-edit'])assert.ok(isComposeView(view));
 for(const view of ['article','post','work','market'])assert.equal(isComposeView(view),false);
 const src=file=>readFileSync(new URL('../../src/'+file,import.meta.url),'utf8');
 assert.match(src('modules/redesign.js'),/addEventListener\('change',syncComposeViewport\)/);
 assert.match(src('modules/redesign.js'),/else delete document.body.dataset.mobileCompose/);
 assert.match(src('styles/compose.css'),/max-width:820px; margin:0 auto/);
 assert.match(src('styles/toast.css'),/prefers-reduced-motion:reduce[\s\S]*\.compose-dropzone/);
 assert.match(src('modules/redesign.js'),/compose\.css\?v=0\.64\.0/);
});

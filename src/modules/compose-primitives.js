// Native controls shared by the three authoring screens. Each binding returns a disposer.
const reduce = view => view.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
function node(doc, tag, className, label) {
  const el = doc.createElement(tag);
  if (className) el.className = className;
  if (tag === 'button') el.type = 'button';
  if (label !== undefined) el.textContent = String(label);
  return el;
}

function lifetime(parent) {
  const controller = new AbortController();
  const stop = () => controller.abort();
  if (parent?.aborted) stop();
  else parent?.addEventListener('abort', stop, {once: true, signal: controller.signal});
  return controller;
}

const toastControls = new WeakMap();
const marks = {
  success: 'M5 12l4 4 10-10',
  warning: 'M12 7v6m0 4v.1M12 2 1.8 21h20.4Z',
  loading: 'M21 12a9 9 0 1 1-9-9'
};
function statusIcon(doc, type) {
  const svg = doc.createElementNS('http://www.w3.org/2000/svg','svg');
  const path = doc.createElementNS(svg.namespaceURI,'path');
  svg.setAttribute('aria-hidden','true');
  svg.setAttribute('viewBox','0 0 24 24');
  path.setAttribute('d', marks[type]);
  svg.append(path);
  return svg;
}

// The returned handle lets an upload replace its loading toast in place.
export function showToast(message, options = {}) {
  if (typeof options === 'string') options = {type: options};
  const stack = options.stack || document.getElementById('toast-stack');
  const doc = stack.ownerDocument, view = doc.defaultView;
  const item = node(doc,'div','toast compose-toast');
  let timer, exiting = false;
  function remove() {
    if (!toastControls.delete(item)) return;
    exiting = true;
    view.clearTimeout(timer);
    item.remove();
  }
  function dismiss() {
    if (exiting) return;
    exiting = true;
    item.dataset.leaving = '1';
    view.clearTimeout(timer);
    if (reduce(view)) remove();
    else timer = view.setTimeout(remove, 170);
  }
  function resume() {
    // A focused action fires focusout synchronously when its containing toast is removed.
    if (exiting) return;
    view.clearTimeout(timer);
    const duration = options.duration ?? (options.type === 'loading' ? 0 : options.action ? 6500 : 3300);
    if (duration > 0) timer = view.setTimeout(dismiss, duration);
  }
  function update(text, next = {}) {
    if (exiting) return;
    options = {...options, ...next};
    const {type,action} = options;
    const kind = type === 'error' || type === 'warning' ? 'warning' : type === 'loading' ? 'loading' : 'success';
    item.dataset.kind = kind;
    item.setAttribute('role',kind === 'warning' ? 'alert' : 'status');
    item.replaceChildren(statusIcon(doc,kind),node(doc,'span','compose-toast-message',text));
    if (action?.label && typeof action.onClick === 'function') {
      const button = node(doc,'button','compose-toast-action',action.label);
      button.addEventListener('click',()=>{ dismiss(); action.onClick(); },{once:true});
      item.append(button);
    }
    const close = node(doc,'button','compose-toast-close','×');
    close.setAttribute('aria-label','关闭提示');
    close.addEventListener('click',dismiss);
    item.append(close);
    resume();
  }
  for (const type of ['pointerenter','focusin']) item.addEventListener(type,()=>{if(!exiting)view.clearTimeout(timer);});
  for (const type of ['pointerleave','focusout']) item.addEventListener(type,resume);
  while (stack.children.length >= 3) {
    const old = stack.firstElementChild;
    if (toastControls.has(old)) toastControls.get(old)();
    else old.remove();
  }
  toastControls.set(item,remove);
  update(message);
  stack.append(item);
  return {dismiss, update};
}

export function bindDropzone(zone, {onFiles, acceptPaste=false, signal:parent, onError, accept='image/*', multiple=true}={}) {
  const doc = zone.ownerDocument, life = lifetime(parent), {signal} = life;
  const existing = zone.querySelector('input[type=file]');
  const input = existing || node(doc,'input');
  if (!existing) {
    input.type='file'; input.accept=accept; input.multiple=multiple; input.hidden=true;
    zone.append(input);
  }
  const bar = node(doc,'progress','compose-progress');
  bar.max=100; bar.hidden=true; bar.setAttribute('aria-label','上传进度');
  zone.append(bar);
  const originalRole=zone.getAttribute('role'), originalTab=zone.getAttribute('tabindex');
  const native = zone.matches('button,a[href]');
  if (!native) {zone.tabIndex=0;zone.setAttribute('role','button');}
  zone.classList.add('compose-dropzone');
  let depth=0, busy=false;
  const disabled=()=>busy||input.disabled||zone.matches(':disabled,[aria-disabled=true]');
  function progress(percent) {
    if (signal.aborted) return;
    bar.hidden=false;
    if (Number.isFinite(percent)) bar.value=clamp(percent,0,100);
    else bar.removeAttribute('value');
  }
  async function upload(files) {
    if (disabled() || !files.length || signal.aborted) return;
    busy=true;
    zone.setAttribute('aria-busy','true');
    progress();
    try { await onFiles(files,progress,signal); }
    catch (err) {
      if (!signal.aborted) {
        if (onError) onError(err);
        else showFieldHint(zone,err?.message || '上传失败，请重试',{signal});
      }
    } finally {
      busy=false;bar.hidden=true;
      zone.removeAttribute('aria-busy');
    }
  }
  function clear() {depth=0;delete zone.dataset.dragging;}
  input.addEventListener('change',()=>{
    const files=Array.from(input.files);
    input.value='';
    void upload(files);
  },{signal});
  zone.addEventListener('click',e=>{
    if (e.target===input || e.target!==zone && e.target.closest('a,button,label,input')) return;
    e.preventDefault();
    if (!disabled()) input.click();
  },{signal});
  if (!native) zone.addEventListener('keydown',e=>{
    if (e.target!==zone || !['Enter',' '].includes(e.key)) return;
    e.preventDefault();
    if (!disabled()) input.click();
  },{signal});
  for(const type of ['dragenter','dragover']) zone.addEventListener(type,e=>{
    e.preventDefault();
    if(disabled())return;
    if(type==='dragenter')depth++;
    if(e.dataTransfer)e.dataTransfer.dropEffect='copy';
    zone.dataset.dragging='1';
  },{signal});
  zone.addEventListener('dragleave',()=>{if(--depth<=0)clear();},{signal});
  zone.addEventListener('drop',e=>{
    e.preventDefault();clear();
    void upload(Array.from(e.dataTransfer?.files||[]));
  },{signal});
  if(acceptPaste)doc.addEventListener('paste',e=>{
    const target=e.target?.closest?.('.compose-dropzone');
    if(e.defaultPrevented||target&&target!==zone||disabled()||!zone.isConnected||zone.closest('[hidden],[inert]'))return;
    const images=Array.from(e.clipboardData?.files||[]).filter(file=>file.type.startsWith('image/'));
    if(!images.length)return;
    e.preventDefault();
    void upload(images);
  },{signal});
  function clean() {
    clear();bar.remove();
    zone.removeAttribute('aria-busy');
    zone.classList.remove('compose-dropzone');
    if(!existing)input.remove();
    if(!native)for(const [key,val] of [['role',originalRole],['tabindex',originalTab]])
      val===null ? zone.removeAttribute(key) : zone.setAttribute(key,val);
  }
  if(signal.aborted)clean();
  else signal.addEventListener('abort',clean,{once:true});
  return Object.assign(()=>life.abort(),{progress,input});
}

export function reorderItems(items,from,to) {
  const next=items.slice();
  if (![from,to].every(n=>Number.isInteger(n)&&n>=0&&n<items.length)) return next;
  next.splice(to,0,...next.splice(from,1));
  return next;
}

// Direct child tiles can be replaced by the caller after onReorder(from, to).
export function bindSortableGrid(container, {itemSelector, onReorder, onRemove, signal:parent}) {
  const doc=container.ownerDocument,view=doc.defaultView,life=lifetime(parent),{signal}=life;
  const tiles=()=>Array.from(container.children).filter(el=>el.matches(itemSelector));
  const originals=new WeakMap();
  const live=node(doc,'span','sr-only');
  live.setAttribute('role','status');
  container.after(live);
  container.classList.add('compose-grid');
  function refresh(){
    tiles().forEach((tile,i)=>{
      if(!originals.has(tile))originals.set(tile,[tile.getAttribute('tabindex'),tile.getAttribute('aria-label')]);
      tile.tabIndex=0;
      tile.dataset.sortTile='1';
      tile.setAttribute('aria-label',`第 ${i+1} 张图片${i===0?'，封面':''}，按 Alt 和方向键调整顺序`);
      const badge=tile.querySelector('[data-sort-cover]');
      if(i===0&&!badge){
        const mark=node(doc,'span','compose-cover','封面');mark.dataset.sortCover='';tile.append(mark);
      }else if(i>0)badge?.remove();
      if(onRemove){
        let remove=tile.querySelector('[data-sort-remove]');
        if(!remove){remove=node(doc,'button','compose-remove','×');remove.dataset.sortRemove='';tile.append(remove);}
        remove.setAttribute('aria-label','删除第 '+(i+1)+' 张图片');
      }
    });
  }
  let drag;
  function move(tile,index){
    const nodes=tiles(),old=nodes.indexOf(tile);
    if(index===old||old<0||!nodes[index])return;
    const offsets=nodes.map(el=>[el.offsetLeft,el.offsetTop]);
    const focused=doc.activeElement===tile;
    container.insertBefore(tile,index<old?nodes[index]:nodes[index].nextSibling);
    if(focused)tile.focus({preventScroll:true});
    if(!reduce(view))nodes.forEach((el,i)=>{
      if(el===tile)return;
      const x=offsets[i][0]-el.offsetLeft,y=offsets[i][1]-el.offsetTop;
      if(x||y)el.animate?.([{transform:`translate(${x}px,${y}px)`},{transform:'none'}],{duration:165,easing:'ease-out'});
    });
    refresh();
  }
  function commit(from,to){
    if(from===to||to<0)return;
    onReorder(from,to);
    refresh();
    live.textContent=`图片已移到第 ${to+1} 位${to===0?'，已设为封面':''}`;
  }
  function tileAt(event){
    const tile=event.target.closest(itemSelector);
    return tile?.parentElement===container?tile:null;
  }
  container.addEventListener('click',e=>{
    const tile=tileAt(e);
    if(!tile||!onRemove||!e.target.closest('[data-sort-remove]'))return;
    const index=tiles().indexOf(tile);
    onRemove(index);
    if(signal.aborted||tile.parentElement===container)return;
    refresh();
    const remaining=tiles();
    const next=remaining[index]||remaining.at(-1);
    next?.focus({preventScroll:true});
    live.textContent='已删除第 '+(index+1)+' 张图片，还剩 '+remaining.length+' 张';
  },{signal});
  container.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&drag){e.preventDefault();e.stopPropagation();finish(true);return;}
    const tile=tileAt(e);
    if(drag||!e.altKey||!tile||e.target!==tile)return;
    const all=tiles(),from=all.indexOf(tile);
    const columns=all.filter(t=>t.offsetTop===all[0].offsetTop).length;
    const delta={ArrowLeft:-1,ArrowRight:1,ArrowUp:-columns,ArrowDown:columns}[e.key];
    if(!delta)return;
    e.preventDefault();
    const to=clamp(from+delta,0,all.length-1);
    move(tile,to);commit(from,to);tiles()[to]?.focus({preventScroll:true});
  },{signal});
  container.addEventListener('dragstart',e=>e.preventDefault(),{signal});
  container.addEventListener('pointerdown',e=>{
    const tile=tileAt(e);
    if(!tile||drag||e.isPrimary===false||e.button!==0||e.target.closest('button,input,a,video'))return;
    const all=tiles();
    if(all.length<2)return;
    tile.focus({preventScroll:true});
    drag={tile,id:e.pointerId,x:e.clientX,y:e.clientY,left:tile.offsetLeft,top:tile.offsetTop,from:all.indexOf(tile),
      rects:all.map(el=>el.getBoundingClientRect()),active:false};
    container.setPointerCapture(e.pointerId);
  },{signal});
  container.addEventListener('pointermove',e=>{
    if(!drag||drag.id!==e.pointerId)return;
    const {tile,x,y,rects,left,top}=drag,dx=e.clientX-x,dy=e.clientY-y;
    if(!drag.active&&Math.hypot(dx,dy)<5)return;
    drag.active=true;
    tile.dataset.sorting='1';
    const to=rects.findIndex(r=>e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top&&e.clientY<=r.bottom);
    if(to!==-1)move(tile,to);
    tile.style.transform=`translate3d(${dx+left-tile.offsetLeft}px,${dy+top-tile.offsetTop}px,0) scale(1.04)`;
  },{signal});
  function finish(cancel) {
    if(!drag)return;
    const {tile,from,id,active}=drag;
    drag=null;
    if(container.hasPointerCapture(id))container.releasePointerCapture(id);
    if(!active)return;
    delete tile.dataset.sorting;
    tile.style.removeProperty('transform');
    if(cancel)move(tile,from);
    else commit(from,tiles().indexOf(tile));
  }
  for(const type of ['pointerup','pointercancel','lostpointercapture'])container.addEventListener(type,e=>{
    if(e.pointerId===drag?.id)finish(type!=='pointerup');
  },{signal});
  view.addEventListener('blur',()=>finish(true),{signal});
  const observer=new view.MutationObserver(refresh);
  observer.observe(container,{childList:true});
  refresh();
  function clean(){
    observer.disconnect();finish(true);live.remove();
    container.classList.remove('compose-grid');
    for(const el of tiles()){
      delete el.dataset.sortTile;
      el.querySelector('[data-sort-cover]')?.remove();
      el.querySelector('[data-sort-remove]')?.remove();
      const [tab,label]=originals.get(el)||[];
      if(tab==null)el.removeAttribute('tabindex');else el.setAttribute('tabindex',tab);
      if(label==null)el.removeAttribute('aria-label');else el.setAttribute('aria-label',label);
    }
  }
  if(signal.aborted)clean();
  else signal.addEventListener('abort',clean,{once:true});
  return Object.assign(()=>life.abort(),{refresh});
}

function anchorPopup(el,popup,signal,{sheet=false,preferAbove=false,avoid}={}) {
  const view=el.ownerDocument.defaultView;
  function position() {
    const viewport=view.visualViewport;
    const width=viewport?.width||view.innerWidth,height=viewport?.height||view.innerHeight;
    const left=viewport?.offsetLeft||0,top=viewport?.offsetTop||0;
    const mobile=sheet&&width<=640;
    popup.dataset.sheet=mobile?'1':'0';
    popup.style.maxWidth=Math.max(1,width-24)+'px';
    popup.style.maxHeight=Math.max(1,height-24)+'px';
    const box=el.getBoundingClientRect();
    const start=avoid?Math.max(box.left,avoid.getBoundingClientRect().right+10):box.left;
    if(avoid&&start<box.right)popup.style.maxWidth=Math.min(width-24,box.right-start)+'px';
    const {width:w,height:h}=popup.getBoundingClientRect();
    const below=top+height-box.bottom,above=box.top-top;
    const up=preferAbove&&above>=h+20||below<h+18&&above>below;
    const y=up?box.top-h-8:box.bottom+8;
    const x=preferAbove&&width<=640?box.right-w:start;
    popup.style.left=(mobile?left+(width-w)/2:clamp(x,left+12,left+width-w-12))+'px';
    popup.style.top=(mobile?top+height-h-12:clamp(y,top+12,top+height-h-12))+'px';
  }
  position();
  for(const owner of [view,view.visualViewport])for(const type of ['scroll','resize'])
    owner?.addEventListener(type,position,{signal,passive:true,capture:true});
  return position;
}

let uid=0;
const hints=new WeakMap();
export function showFieldHint(el,msg,{duration=4500,signal:parent,anchor=el,preferAbove=false,avoid}={}) {
  hints.get(el)?.();
  if(!msg||parent?.aborted)return ()=>{};
  const doc=el.ownerDocument,view=doc.defaultView,life=lifetime(parent),{signal}=life;
  const hint=node(doc,'div','compose-hint',msg);
  hint.id='compose-hint-'+(++uid);
  hint.setAttribute('role','alert');
  const described=el.getAttribute('aria-describedby');
  el.setAttribute('aria-describedby',[described,hint.id].filter(Boolean).join(' '));
  (el.closest('dialog[open]')||doc.body).append(hint);
  anchorPopup(anchor,hint,signal,{preferAbove,avoid});
  const close=()=>life.abort();
  const timer=duration>0?view.setTimeout(close,duration):null;
  hints.set(el,close);
  el.addEventListener('input',close,{signal});
  doc.addEventListener('keydown',e=>{if(e.key==='Escape')close();},{signal});
  signal.addEventListener('abort',()=>{
    view.clearTimeout(timer);
    hint.remove();hints.delete(el);
    if(described)el.setAttribute('aria-describedby',described);
    else el.removeAttribute('aria-describedby');
  },{once:true});
  return close;
}

const animationStops=new WeakMap();
export function animateNumber(el,targetValue,{duration=360,signal,format}={}) {
  animationStops.get(el)?.();
  const view=el.ownerDocument.defaultView;
  const target=Number(targetValue),from=Number(el.textContent.replaceAll(',','').trim())||0;
  if(!Number.isFinite(target)||signal?.aborted)return ()=>{};
  const digits=Math.min(8,String(target).split('.')[1]?.length||0);
  const display=format||((n)=>n.toFixed(digits));
  const paint=n=>{el.textContent=display(n);};
  if(from===target||duration<=0||reduce(view)||!view.requestAnimationFrame){
    paint(target);return ()=>{};
  }
  const animation=el.animate?.([{transform:'translateY(.2em)',opacity:.55},{transform:'translateY(0)',opacity:1}],{duration,easing:'ease-out'});
  let start,frame;
  const stop=()=>{
    view.cancelAnimationFrame(frame);
    animation?.cancel();
    signal?.removeEventListener('abort',stop);
    animationStops.delete(el);
  };
  const step=now=>{
    start??=now;
    const t=clamp((now-start)/duration,0,1);
    if(t>=1){paint(target);stop();return;}
    paint(from+(target-from)*(1-(1-t)**3));
    frame=view.requestAnimationFrame(step);
  };
  animationStops.set(el,stop);
  signal?.addEventListener('abort',stop,{once:true});
  frame=view.requestAnimationFrame(step);
  return stop;
}

// Calendar days use local noon so a UTC offset or daylight-saving change cannot shift a selection.
const pad=n=>String(n).padStart(2,'0');
const iso=d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
function localDay(value) {
  if(value instanceof Date&&Number.isFinite(value.getTime()))value=iso(value);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return null;
  const date=new Date(value+'T12:00:00');
  return Number.isFinite(date.getTime())&&iso(date)===value?date:null;
}
function shiftMonth(d,delta) {
  const month=new Date(d.getFullYear(),d.getMonth()+delta,1,12);
  const last=new Date(month.getFullYear(),month.getMonth()+1,0,12).getDate();
  month.setDate(Math.min(d.getDate(),last));return month;
}

export function mountDayPicker(trigger,{value,minDate,onSelect,signal:parent}={}) {
  const doc=trigger.ownerDocument,life=lifetime(parent),{signal}=life;
  const min=localDay(minDate), earliest=d=>min&&d<min?new Date(min):d;
  const initial=localDay(value);
  let selected=initial&&earliest(initial).getTime()===initial.getTime()?iso(initial):'';
  let focus,session,dialog,grid,caption,prev,position;
  const attrs=['aria-expanded','aria-haspopup','aria-controls'];
  const original=attrs.map(name=>trigger.getAttribute(name));
  trigger.setAttribute('aria-haspopup','dialog');
  trigger.setAttribute('aria-expanded','false');
  function close() {
    if(!dialog)return;
    session.abort();
    if(dialog.open)dialog.close();
    dialog.remove();dialog=null;
    trigger.setAttribute('aria-expanded','false');trigger.removeAttribute('aria-controls');
    if(!signal.aborted&&trigger.isConnected)trigger.focus({preventScroll:true});
  }
  function select(day) {
    const date=localDay(day);
    if(signal.aborted||!date||min&&date<min)return false;
    selected=iso(date);
    trigger.dataset.value=selected;
    if(trigger.matches('input'))trigger.value=selected;
    else {
      const label=trigger.querySelector('[data-day-label]');
      if(label)label.textContent=selected;
      else if(!trigger.children.length)trigger.textContent=selected;
    }
    close();onSelect?.(selected);
    return true;
  }
  function render(focusDay=true) {
    const year=focus.getFullYear(),month=focus.getMonth();
    caption.textContent=year+' 年 '+(month+1)+' 月';
    prev.disabled=Boolean(min&&new Date(year,month,0,12)<min);
    const first=new Date(year,month,1,12),last=new Date(year,month+1,0,12).getDate();
    const offset=(first.getDay()+6)%7,today=iso(new Date());
    grid.replaceChildren();
    const week=node(doc,'div','compose-week');
    week.setAttribute('role','row');
    for(const title of '一二三四五六日'){
      const header=node(doc,'span','',title);
      header.setAttribute('role','columnheader');week.append(header);
    }
    grid.append(week);
    let active,row;
    for(let i=0;i<Math.ceil((last+offset)/7)*7;i++){
      if(i%7===0){row=node(doc,'div','compose-week');row.setAttribute('role','row');grid.append(row);}
      const index=i-offset+1,cell=node(doc,'span');
      cell.setAttribute('role','gridcell');row.append(cell);
      if(index<1||index>last)continue;
      const day=new Date(year,month,index,12),key=iso(day);
      const b=node(doc,'button','compose-day',index);
      b.dataset.day=key;
      b.setAttribute('aria-label',year+' 年 '+(month+1)+' 月 '+index+' 日');
      b.disabled=Boolean(min&&day<min);
      b.tabIndex=-1;
      if(index===focus.getDate()){active=b;b.tabIndex=0;}
      if(key===today)b.setAttribute('aria-current','date');
      cell.setAttribute('aria-selected',String(key===selected));
      cell.append(b);
    }
    position?.();
    if(focusDay)active?.focus({preventScroll:true});
  }
  function month(delta,refocus=false) {
    focus=earliest(shiftMonth(focus,delta));render(refocus);
  }
  function open() {
    if(signal.aborted||dialog||trigger.disabled)return;
    focus=earliest(localDay(selected)||localDay(iso(new Date())));
    session=lifetime(signal);
    const opts={signal:session.signal};
    dialog=node(doc,'dialog','compose-calendar');
    dialog.id='compose-date-'+(++uid);
    dialog.setAttribute('aria-label','选择日期');
    trigger.setAttribute('aria-controls',dialog.id);trigger.setAttribute('aria-expanded','true');
    const head=node(doc,'header','compose-calendar-nav');
    prev=node(doc,'button','','‹');
    prev.setAttribute('aria-label','上个月');
    const next=node(doc,'button','','›');next.setAttribute('aria-label','下个月');
    caption=node(doc,'strong');caption.setAttribute('aria-live','polite');caption.id=dialog.id+'-label';
    head.append(prev,caption,next);
    grid=node(doc,'div','compose-calendar-grid');
    grid.setAttribute('role','grid');grid.setAttribute('aria-labelledby',caption.id);
    const done=node(doc,'button','compose-calendar-close','取消');
    dialog.append(head,grid,done);
    prev.addEventListener('click',()=>month(-1),opts);
    next.addEventListener('click',()=>month(1),opts);
    done.addEventListener('click',close,opts);
    dialog.addEventListener('cancel',e=>{e.preventDefault();e.stopPropagation();close();},opts);
    dialog.addEventListener('click',e=>{
      const b=e.target.closest('[data-day]');
      if(b&&!b.disabled)select(b.dataset.day);
      else if(e.target===dialog){
        const r=dialog.getBoundingClientRect();
        if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close();
      }
    },opts);
    dialog.addEventListener('keydown',e=>{
      if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close();return;}
      const date=localDay(e.target.dataset.day);
      if(!date)return;
      const day=(date.getDay()+6)%7;
      const delta={ArrowLeft:-1,ArrowRight:1,ArrowDown:7,ArrowUp:-7,Home:-day,End:6-day}[e.key];
      if(e.key==='PageUp'||e.key==='PageDown'){
        e.preventDefault();focus=date;month(e.key==='PageUp'?-1:1,true);return;
      }
      if(!Number.isInteger(delta))return;
      e.preventDefault();date.setDate(date.getDate()+delta);focus=earliest(date);render();
    },opts);
    doc.body.append(dialog);
    position=null;
    render(false);dialog.showModal();
    position=anchorPopup(trigger,dialog,session.signal,{sheet:true});
    grid.querySelector('[tabindex="0"]')?.focus({preventScroll:true});
  }
  trigger.addEventListener('click',e=>{e.preventDefault();open();},{signal});
  trigger.addEventListener('keydown',e=>{
    if(e.key==='ArrowDown'||e.key==='Enter'||e.key===' '){e.preventDefault();open();}
  },{signal});
  function clean(){
    close();
    attrs.forEach((key,i)=>original[i]===null?trigger.removeAttribute(key):trigger.setAttribute(key,original[i]));
  }
  if(signal.aborted)clean();else signal.addEventListener('abort',clean,{once:true});
  return Object.assign(()=>life.abort(),{open,close,select});
}

const frames={
  'post-edit':['#community-editor','[data-community-publish]','发布帖子'],
  'work-edit':['#work-editor-form','[data-submit-mode="submit"]','上架作品'],
  publish:['#publish-form','#publish-submit','发布任务']
};
export function isComposeView(view){return Object.hasOwn(frames,view);}

export function mountComposeFrame(root,view,{signal,cancel}){
  if(!isComposeView(view)||signal.aborted)return;
  const doc=root.ownerDocument;
  const [formSelector,selector,title]=frames[view];
  const form=root.querySelector(formSelector),submit=form?.querySelector(selector);
  const header=node(doc,'header','compose-top');
  const back=node(doc,'button','compose-back','取消');
  const publish=node(doc,'button','compose-submit',view==='work-edit'?'提交审核':'发布');
  const caption=node(doc,'strong','',view==='work-edit'&&form?.dataset.workId?'编辑作品':title);
  header.append(back,caption,publish);
  root.dataset.composeView=view;
  root.prepend(header);
  back.addEventListener('click',cancel,{signal});
  const actions=submit?.parentElement;
  const bar=actions?.closest('.community-compose-footer')||actions;
  let preview,dialog,observer;
  if(submit) {
    actions.dataset.composeActions='';
    bar.dataset.composeBar='';
    submit.dataset.composePrimary='';
    const sync=()=>{publish.disabled=submit.disabled;publish.setAttribute('aria-label',submit.textContent.trim()||publish.textContent);};
    sync();
    observer=new doc.defaultView.MutationObserver(sync);
    observer.observe(submit,{attributes:true,attributeFilter:['disabled'],childList:true,subtree:true});
    publish.addEventListener('click',()=>{if(!submit.disabled)submit.click();},{signal});
    if(!form.querySelector('[data-action="community-preview"],[data-compose-preview]')){
      preview=node(doc,'button','secondary-button','预览');
      preview.dataset.composePreview='';
      actions.insertBefore(preview,submit);
      preview.addEventListener('click',()=>{
        if(dialog?.open)return;
        dialog=node(doc,'dialog','compose-preview');
        dialog.setAttribute('aria-label',title+'预览');
        const field=name=>form.elements.namedItem(name)?.value?.trim()||'';
        dialog.append(node(doc,'h2','',field('title')||'未填写标题'));
        const fields=view==='publish'?['description','budget','deadline','tags']:['summary','description','tags'];
        for(const name of fields){
          const value=field(name);
          if(!value)continue;
          const line=name==='budget'?'预算 ¥'+value:name==='deadline'?'期望交付 '+value:value;
          dialog.append(node(doc,'p','',line));
        }
        const close=node(doc,'button','secondary-button','继续编辑');
        const current=dialog;
        close.addEventListener('click',()=>current.close());
        current.addEventListener('close',()=>current.remove(),{once:true});
        current.append(close);doc.body.append(current);current.showModal();
      },{signal});
    }
  } else publish.hidden=true;
  signal.addEventListener('abort',()=>{
    observer?.disconnect();
    header.remove();preview?.remove();
    if(dialog?.open)dialog.close();
    dialog?.remove();
    delete root.dataset.composeView;
    if(submit){
      delete actions.dataset.composeActions;delete bar.dataset.composeBar;
      delete submit.dataset.composePrimary;
    }
  },{once:true});
}

import {h} from './shared-ui.js';
import {request,queryPath} from './api-client.js';

const endpoint='/api/public/rankings/agent-matrix';
const validId=value=>typeof value==='string'&&/^[a-z0-9][a-z0-9-]{0,79}$/.test(value);
const safeUrl=value=>{try{const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password?url.href:null;}catch{return null;}};
const safeColor=value=>typeof value==='string'&&/^(?:#[a-f0-9]{3,8}|hsl\(\d{1,3} \d{1,3}% \d{1,3}%\))$/i.test(value)?value:'#747b75';
const scoreText=row=>Number.isFinite(row.score)?new Intl.NumberFormat('zh-CN',{maximumFractionDigits:2}).format(row.score):'';
const emptyData=()=>({agents:[],models:[],links:[]});


const orderKey='mijie.agent-model-order.v1';
export function orderedAgentModelNodes(rows,order=[]){
 const positions=new Map(order.filter(validId).map((id,index)=>[id,index]));
 return rows.map((row,index)=>({row,index})).sort((a,b)=>(positions.get(a.row.id)??order.length+a.index)-(positions.get(b.row.id)??order.length+b.index)).map(({row})=>row);
}
export function moveAgentModelNode(order,id,targetId,after=false){
 if(!validId(id)||!validId(targetId)||id===targetId||!order.includes(id)||!order.includes(targetId))return [...order];
 const next=order.filter(value=>value!==id),index=next.indexOf(targetId);
 next.splice(index+(after?1:0),0,id);
 return next;
}

export function filterAgentModelGraph(payload,{scope='global',query=''}={}){
 const agents=(payload?.agents||[]).filter(row=>validId(row?.id)&&typeof row.name==='string');
 const models=(payload?.models||[]).filter(row=>validId(row?.id)&&typeof row.name==='string'&&(scope!=='domestic'||row.region==='cn'));
 const agentIds=new Set(agents.map(row=>row.id)),modelIds=new Set(models.map(row=>row.id));
 const links=(payload?.links||[]).filter(row=>agentIds.has(row?.agentId)&&modelIds.has(row?.modelId));
 const q=String(query).normalize('NFKC').trim().toLowerCase();
 if(!q)return {agents,models,links};
 const matches=row=>[row.name,row.id,row.maker,row.tagline].some(value=>String(value||'').normalize('NFKC').toLowerCase().includes(q));
 const directAgents=new Set(agents.filter(matches).map(row=>row.id));
 const directModels=new Set(models.filter(matches).map(row=>row.id));
 const visibleLinks=links.filter(row=>directAgents.has(row.agentId)||directModels.has(row.modelId));
 const visibleAgents=new Set([...directAgents,...visibleLinks.map(row=>row.agentId)]);
 const visibleModels=new Set([...directModels,...visibleLinks.map(row=>row.modelId)]);
 return {agents:agents.filter(row=>visibleAgents.has(row.id)),models:models.filter(row=>visibleModels.has(row.id)),links:visibleLinks};
}

export function toggleAgentModelSelection(current,kind,id){
 if(!['agent','model'].includes(kind)||!validId(id))return null;
 return current?.kind===kind&&current.id===id?null:{kind,id};
}
export function agentModelSelectedLinks(payload,selection){
 if(!selection)return [];
 const nodes=selection.kind==='agent'?payload?.agents:payload?.models;
 if(!nodes?.some(row=>row.id===selection.id))return [];
 return (payload.links||[]).filter(row=>selection.kind==='agent'?row.agentId===selection.id:row.modelId===selection.id);
}

function graphNodes(data,selection){
 const links=agentModelSelectedLinks(data,selection);
 const connectedAgents=new Set(links.map(row=>row.agentId)),connectedModels=new Set(links.map(row=>row.modelId));
 const node=(row,kind)=>{
  const selected=selection?.kind===kind&&selection.id===row.id;
  const connected=(kind==='agent'?connectedAgents:connectedModels).has(row.id);
  const classes=selected?' is-selected':selection?(connected?' is-connected':' is-dimmed'):'';
  const count=(data.links||[]).filter(link=>kind==='agent'?link.agentId===row.id:link.modelId===row.id).length;
  const color=row.makerColor?safeColor(row.makerColor):null;
  return '<button type="button" class="amg-node'+classes+(color?' amg-node-tinted':'')+'"'+(color?' style="--amg-maker:'+h(color)+'"':'')+' data-amg-kind="'+kind+'" data-amg-id="'+h(row.id)+'" aria-pressed="'+selected+'" aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown" title="长按拖动排序，或按 Alt 加上下方向键">'+
   '<span class="amg-node-copy"><strong>'+h(row.name)+'</strong>'+'</span>'+
   (kind==='agent'&&count?'<span class="amg-count" aria-label="'+h(count)+' 款原生支持模型">'+h(count)+'</span>':scoreText(row)?'<span class="amg-score" title="'+h(row.metricName||'榜单分数')+'">'+h(scoreText(row))+'</span>':'')+'</button>';
 };
 return '<div class="amg-column amg-agents"><h3>Agent 平台</h3>'+data.agents.map(row=>node(row,'agent')).join('')+'</div>'+
  '<svg class="amg-links-svg" aria-hidden="true"></svg>'+
  '<div class="amg-column amg-models"><h3>AI 模型</h3>'+data.models.map(row=>node(row,'model')).join('')+'</div>';
}
function graphSummary(data,selection){
 if(!selection)return '';
 const row=(selection.kind==='agent'?data.agents:data.models).find(row=>row.id===selection.id);
 if(!row)return '';
 const count=agentModelSelectedLinks(data,selection).length;
 const description=selection.kind==='agent'?(count?'原生支持 '+count+' 款模型':'暂未收录原生模型关系'):count+' 个原生支持平台'+(scoreText(row)?' · '+scoreText(row)+' '+(row.metricName||'分'):'');
 const url=selection.kind==='agent'?safeUrl(row.url):null;
 return '<span><strong>'+h(row.name)+'</strong> · '+h(description)+'</span>'+
  (url?'<a href="'+h(url)+'" target="_blank" rel="noopener noreferrer">官网 ↗</a>':'')+
  '<button type="button" data-amg-clear>清除选择</button>';
}
export function renderAgentModelGraph(payload,{scope='global',query='',selection=null}={}){
 scope=scope==='domestic'?'domestic':'global';
 const data=filterAgentModelGraph(payload,{scope,query});
 return '<section class="agent-model-graph" data-agent-model-graph data-amg-scope="'+scope+'" data-amg-payload="'+h(JSON.stringify(payload||emptyData()))+'" aria-label="模型与 Agent 平台原生支持关系">'+
  '<header class="amg-header"><h2>模型与 Agent 平台原生支持关系</h2><div class="amg-controls"><div class="amg-scopes" role="group" aria-label="模型范围">'+
  '<button type="button" data-amg-scope="global" aria-pressed="'+(scope==='global')+'">全球模型（含国模）</button><button type="button" data-amg-scope="domestic" aria-pressed="'+(scope==='domestic')+'">国模</button></div>'+
  '<label class="amg-search"><span>搜索平台或模型</span><input type="search" data-amg-search placeholder="搜索平台或模型" value="'+h(query)+'" maxlength="80"></label></div>'+
  '<p class="amg-guide">点击查看原生支持连线，再次点击取消；长按拖动排序，键盘用 Alt + ↑↓</p></header>'+
  '<div class="amg-summary" data-amg-summary role="status" '+(!selection?'hidden':'')+'>'+graphSummary(data,selection)+'</div>'+
  '<p class="amg-status" data-amg-status role="status" hidden></p>'+
  '<div class="amg-canvas" data-amg-canvas>'+graphNodes(data,selection)+'</div>'+
  '<p class="amg-empty" data-amg-empty '+(data.agents.length||data.models.length?'hidden':'')+'>当前范围没有匹配的平台或模型。</p></section>';
}

export function mountAgentModelGraph(root,{fetchImpl=request}={}){
 const panel=root?.matches?.('[data-agent-model-graph]')?root:root?.querySelector('[data-agent-model-graph]');
 if(!panel)return ()=>{};
 const doc=panel.ownerDocument,view=doc.defaultView;
 let payload;
 try{payload=JSON.parse(panel.dataset.amgPayload);}catch{payload=emptyData();}
 const cache=new Map([[panel.dataset.amgScope,payload]]);
 let scope=panel.dataset.amgScope==='domestic'?'domestic':'global',query='',selection=null;
 let data=filterAgentModelGraph(payload,{scope}),frame=null,disposed=false,sequence=0,pending=null;
 const canvas=panel.querySelector('[data-amg-canvas]'),summary=panel.querySelector('[data-amg-summary]'),status=panel.querySelector('[data-amg-status]');


 let press=null,drag=null,suppressClickUntil=0,deferredPayload=null,refreshController=null;
 const movements=new Map();
 const reducedMotion=()=>view.matchMedia?.('(prefers-reduced-motion: reduce)').matches===true;
 let orders={agent:[],model:[]};
 try{
  const saved=JSON.parse(view.localStorage.getItem(orderKey));
  for(const kind of ['agent','model'])if(Array.isArray(saved?.[kind]))orders[kind]=[...new Set(saved[kind].filter(validId))].slice(0,200);
 }catch{/* The in-memory order also works when browser storage is unavailable. */}
 function remember(){
  try{view.localStorage.setItem(orderKey,JSON.stringify(orders));}catch{/* Keep the current session's order. */}
 }
 function arrange(){
  for(const [kind,key] of [['agent','agents'],['model','models']]){
   const known=new Set(orders[kind]);
   orders[kind].push(...data[key].map(row=>row.id).filter(id=>!known.has(id)));
   data[key]=orderedAgentModelNodes(data[key],orders[kind]);
  }
 }
 function cancelMovements(){
  for(const animation of movements.values())animation.cancel();
  movements.clear();
 }
 function applyDeferred(){
  if(!deferredPayload||press||drag||disposed)return;
  payload=deferredPayload;deferredPayload=null;paint();
 }
 function cancelPress(){
  if(!press)return;
  view.clearTimeout(press.timer);press=null;applyDeferred();
 }
 function stopDrag(){
  cancelPress();
  if(!drag)return;
  const {node,ghost,pointerId}=drag;
  drag=null;ghost.remove();node.classList.remove('is-drag-placeholder');node.removeAttribute('aria-grabbed');
  try{if(node.hasPointerCapture(pointerId))node.releasePointerCapture(pointerId);}catch{/* The pointer may already have been cancelled. */}
  remember();suppressClickUntil=Date.now()+500;draw();applyDeferred();
 }
 function layoutRect(node){
  const parent=node.offsetParent.getBoundingClientRect();
  return {top:parent.top+node.offsetTop,left:parent.left+node.offsetLeft,width:node.offsetWidth,height:node.offsetHeight};
 }
 function reorder(kind,id,targetId,after){
  const next=moveAgentModelNode(orders[kind],id,targetId,after);
  if(next.every((value,index)=>value===orders[kind][index]))return;
  orders[kind]=next;
  const column=canvas.querySelector(kind==='agent'?'.amg-agents':'.amg-models');
  const rows=[...column.querySelectorAll('[data-amg-kind]')];
  const before=new Map(rows.map(node=>[node,node.getBoundingClientRect()]));
  cancelMovements();
  const position=new Map(orders[kind].map((value,index)=>[value,index]));
  rows.sort((a,b)=>position.get(a.dataset.amgId)-position.get(b.dataset.amgId));
  for(const node of rows)column.append(node);
  if(!reducedMotion())for(const node of rows){
   if(node===drag?.node||typeof node.animate!=='function')continue;
   const previous=before.get(node),current=node.getBoundingClientRect();
   const x=previous.left-current.left,y=previous.top-current.top;
   if(Math.abs(x)<.5&&Math.abs(y)<.5)continue;
   const animation=node.animate([{transform:'translate('+x+'px,'+y+'px)'},{transform:'translate(0,0)'}],
    {duration:180,easing:'cubic-bezier(.2,.8,.2,1)'});
   movements.set(node,animation);
   animation.finished.catch(()=>{}).finally(()=>{if(movements.get(node)===animation)movements.delete(node);schedule();});
  }
  data[kind==='agent'?'agents':'models']=orderedAgentModelNodes(data[kind==='agent'?'agents':'models'],orders[kind]);
  remember();schedule();
 }
 function placeDrag(){
  if(!drag)return;
  drag.ghost.style.transform='translate('+(drag.x-drag.offsetX)+'px,'+(drag.y-drag.offsetY)+'px)';
 }
 function moveDrag(){
  if(!drag)return;
  placeDrag();
  const rows=buttons().filter(node=>node.dataset.amgKind===drag.kind&&node!==drag.node);
  const target=rows.reduce((nearest,node)=>{
   const rect=layoutRect(node),distance=Math.abs(drag.y-(rect.top+rect.height/2));
   return !nearest||distance<nearest.distance?{node,rect,distance}:nearest;
  },null);
  if(target)reorder(drag.kind,drag.id,target.node.dataset.amgId,drag.y>target.rect.top+target.rect.height/2);
 }
 function pointerdown(event){
  if(event.button!==0||event.isPrimary===false)return;
  const node=event.target.closest?.('[data-amg-kind]');
  if(!node)return;
  stopDrag();
  const pendingPress={node,pointerId:event.pointerId,x:event.clientX,y:event.clientY,timer:null};
  pendingPress.timer=view.setTimeout(()=>{
   if(press!==pendingPress||disposed)return;
   press=null;
   const rect=node.getBoundingClientRect(),ghost=node.cloneNode(true);
   ghost.removeAttribute('data-amg-kind');ghost.removeAttribute('data-amg-id');ghost.removeAttribute('aria-keyshortcuts');
   ghost.setAttribute('aria-hidden','true');ghost.tabIndex=-1;ghost.classList.add('amg-drag-ghost');
   ghost.style.width=rect.width+'px';ghost.style.height=rect.height+'px';
   doc.body.append(ghost);
   drag={node,ghost,pointerId:event.pointerId,kind:node.dataset.amgKind,id:node.dataset.amgId,
    x:pendingPress.x,y:pendingPress.y,offsetX:pendingPress.x-rect.left,offsetY:pendingPress.y-rect.top};
   node.classList.add('is-drag-placeholder');node.setAttribute('aria-grabbed','true');
   placeDrag();schedule();
   try{node.setPointerCapture(event.pointerId);}catch{/* Capture is optional for emulated pointers. */}
  },400);
  press=pendingPress;
 }
 function pointermove(event){
  if(press&&event.pointerId===press.pointerId&&Math.hypot(event.clientX-press.x,event.clientY-press.y)>8)cancelPress();
  if(!drag||event.pointerId!==drag.pointerId)return;
  event.preventDefault();drag.x=event.clientX;drag.y=event.clientY;moveDrag();schedule();
 }
 function dragFrame(){
  if(!drag)return;
  const edge=48,top=drag.y<edge,bottom=drag.y>view.innerHeight-edge;
  if(top||bottom)view.scrollBy({top:top?-Math.min(10,(edge-drag.y)/4):Math.min(10,(drag.y-view.innerHeight+edge)/4),behavior:'instant'});
  moveDrag();
 }
 function layoutChanged(){
  if(press)cancelPress();
  if(drag){
   const rect=layoutRect(drag.node);
   drag.ghost.style.width=rect.width+'px';drag.ghost.style.height=rect.height+'px';
   moveDrag();
  }
  schedule();
 }
 const pointerend=event=>{if(press?.pointerId===event.pointerId||drag?.pointerId===event.pointerId)stopDrag();};
 const touchmove=event=>{if(drag)event.preventDefault();};
 const contextmenu=event=>{if(drag)event.preventDefault();};
 async function synchronize(){
  if(refreshController||disposed)return;
  const requestedScope=scope,current=sequence,controller=new AbortController();
  refreshController=controller;
  try{
   const response=await fetchImpl(queryPath(endpoint,{scope:requestedScope}),{signal:controller.signal});
   if(disposed||current!==sequence||requestedScope!==scope)return;
   cache.clear();cache.set(scope,response);
   if(press||drag)deferredPayload=response;
   else{payload=response;paint();}
  }catch{/* Keep the current relationships usable until the next scheduled refresh. */}
  finally{if(refreshController===controller)refreshController=null;}
 }

 const buttons=()=>[...canvas.querySelectorAll('[data-amg-kind]')];
 function draw(){
  frame=null;
  const svg=canvas.querySelector('.amg-links-svg');
  svg.replaceChildren();
  if(disposed)return;
  dragFrame();
  if(!selection){if(drag||movements.size)schedule();return;}
  const rect=canvas.getBoundingClientRect();
  svg.setAttribute('viewBox','0 0 '+rect.width+' '+rect.height);
  for(const link of agentModelSelectedLinks(data,selection)){
   const start=buttons().find(node=>node.dataset.amgKind==='agent'&&node.dataset.amgId===link.agentId);
   const end=buttons().find(node=>node.dataset.amgKind==='model'&&node.dataset.amgId===link.modelId);
   if(!start||!end)continue;
   const a=(drag?.node===start?drag.ghost:start).getBoundingClientRect(),b=(drag?.node===end?drag.ghost:end).getBoundingClientRect();
   const x1=a.right-rect.left,y1=a.top+a.height/2-rect.top,x2=b.left-rect.left,y2=b.top+b.height/2-rect.top;
   const bend=Math.max(12,(x2-x1)*.5);
   const path=doc.createElementNS('http://www.w3.org/2000/svg','path');
   path.setAttribute('class','amg-link');
   path.setAttribute('d','M '+x1+' '+y1+' C '+(x1+bend)+' '+y1+', '+(x2-bend)+' '+y2+', '+x2+' '+y2);
   path.dataset.agentId=link.agentId;path.dataset.modelId=link.modelId;
   const model=data.models.find(row=>row.id===link.modelId);
   path.setAttribute('stroke',safeColor(model?.makerColor));
   svg.append(path);
  }
  if(drag||movements.size)schedule();
 }
 function schedule(){if(!disposed&&(selection||drag||movements.size)&&frame===null)frame=view.requestAnimationFrame(draw);}
 function paint(){
  const focused=doc.activeElement;
  const focusKey=focused?.dataset?.amgKind&&{kind:focused.dataset.amgKind,id:focused.dataset.amgId};
  data=filterAgentModelGraph(payload,{scope,query});
  if(selection&&!(selection.kind==='agent'?data.agents:data.models).some(row=>row.id===selection.id))selection=null;
  arrange();cancelMovements();
  canvas.innerHTML=graphNodes(data,selection);
  summary.innerHTML=graphSummary(data,selection);summary.hidden=!selection;
  panel.querySelector('[data-amg-empty]').hidden=Boolean(data.agents.length||data.models.length);
  for(const button of panel.querySelectorAll('.amg-scopes button'))button.setAttribute('aria-pressed',String(button.dataset.amgScope===scope));
  if(focusKey)buttons().find(node=>node.dataset.amgKind===focusKey.kind&&node.dataset.amgId===focusKey.id)?.focus({preventScroll:true});
  draw();
 }
 async function changeScope(next){
  if(next===scope)return;
  stopDrag();refreshController?.abort();refreshController=null;deferredPayload=null;scope=next;selection=null;sequence++;const current=sequence;
  pending?.abort();pending=null;
  status.hidden=true;
  if(cache.has(scope)){payload=cache.get(scope);paint();return;}
  payload=emptyData();paint();status.textContent='正在读取原生支持关系…';status.hidden=false;
  const controller=new AbortController();pending=controller;
  try{
   const response=await fetchImpl(queryPath(endpoint,{scope}),{signal:controller.signal});
   if(disposed||current!==sequence)return;
   cache.set(scope,response);payload=response;status.hidden=true;paint();
  }catch(error){
   if(disposed||current!==sequence||error.name==='AbortError')return;
   status.textContent='暂时无法读取关系，请切换范围重试。';
  }finally{if(pending===controller)pending=null;}
 }
 function click(event){
  if(Date.now()<suppressClickUntil){event.preventDefault();return;}
  const scopeButton=event.target.closest?.('button[data-amg-scope]');
  if(scopeButton){void changeScope(scopeButton.dataset.amgScope);return;}
  const node=event.target.closest?.('[data-amg-kind]');
  if(node){selection=toggleAgentModelSelection(selection,node.dataset.amgKind,node.dataset.amgId);paint();return;}
  if(event.target.closest?.('[data-amg-clear]')||event.target===canvas||event.target.closest?.('.amg-column')&&!event.target.closest('button')){
   selection=null;paint();
  }
 }
 const input=event=>{if(event.target.matches('[data-amg-search]')){stopDrag();query=event.target.value;paint();}};
 const keydown=event=>{
  const node=event.target.closest?.('[data-amg-kind]');
  if(node&&event.altKey&&['ArrowUp','ArrowDown'].includes(event.key)){
   event.preventDefault();stopDrag();
   const kind=node.dataset.amgKind,rows=buttons().filter(row=>row.dataset.amgKind===kind),index=rows.indexOf(node);
   const target=rows[index+(event.key==='ArrowDown'?1:-1)];
   if(target){reorder(kind,node.dataset.amgId,target.dataset.amgId,event.key==='ArrowDown');node.focus({preventScroll:true});}
   return;
  }
  if(event.key==='Escape'){stopDrag();if(selection){event.preventDefault();selection=null;paint();}}
 };
 paint();
 panel.addEventListener('pointerdown',pointerdown);view.addEventListener('pointermove',pointermove,{passive:false});view.addEventListener('pointerup',pointerend);view.addEventListener('pointercancel',pointerend);
 view.addEventListener('scroll',layoutChanged,{passive:true});view.addEventListener('resize',layoutChanged);panel.addEventListener('amg-ranking-sync',synchronize);
 panel.addEventListener('touchmove',touchmove,{passive:false});panel.addEventListener('contextmenu',contextmenu);
 panel.addEventListener('click',click);panel.addEventListener('input',input);panel.addEventListener('keydown',keydown);
 const observer=view.ResizeObserver?new view.ResizeObserver(layoutChanged):null;
 observer?.observe(canvas);
 doc.fonts?.ready.then(()=>{if(!disposed)schedule();});
 return ()=>{
  disposed=true;stopDrag();cancelMovements();sequence++;pending?.abort();refreshController?.abort();observer?.disconnect();
  if(frame!==null)view.cancelAnimationFrame(frame);
  view.removeEventListener('scroll',layoutChanged);view.removeEventListener('resize',layoutChanged);panel.removeEventListener('amg-ranking-sync',synchronize);
  panel.removeEventListener('pointerdown',pointerdown);view.removeEventListener('pointermove',pointermove);view.removeEventListener('pointerup',pointerend);view.removeEventListener('pointercancel',pointerend);panel.removeEventListener('touchmove',touchmove);panel.removeEventListener('contextmenu',contextmenu);
  panel.removeEventListener('click',click);panel.removeEventListener('input',input);panel.removeEventListener('keydown',keydown);
 };
}

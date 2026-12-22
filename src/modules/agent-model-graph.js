import {formatRankingValue} from './ranking-format.js';
import {h} from './shared-ui.js';
import {request,queryPath} from './api-client.js';

import {canonicalMaker} from './ranking-identity.js';

const endpoint='/api/public/rankings/agent-matrix';
const validId=value=>typeof value==='string'&&/^[a-z0-9][a-z0-9-]{0,79}$/.test(value);
const safeUrl=value=>{try{const url=new URL(value);return url.protocol==='https:'&&!url.port&&!url.username&&!url.password?url.href:null;}catch{return null;}};
const safeColor=value=>typeof value==='string'&&/^(?:#[a-f0-9]{3,8}|hsl\(\d{1,3} \d{1,3}% \d{1,3}%\))$/i.test(value)?value:'#747b75';
const scoreText=row=>Number.isFinite(row.score)?formatRankingValue(row.score):'';
const emptyData=()=>({agents:[],models:[],links:[]});


const shortNames=new Map([['Alibaba','阿里'],['Z AI','智谱'],['Kimi','月之暗面'],['ByteDance','字节']]);
export function groupAgentModelsByMaker(models){
 const groups=[];
 for(const model of models){
  const maker=canonicalMaker(model.maker);
  if(groups.at(-1)?.maker!==maker)groups.push({maker,label:shortNames.get(maker)||maker,color:safeColor(model.makerColor),models:[]});
  groups.at(-1).models.push(model);
 }
 return groups;
}

export function filterAgentModelGraph(payload,{scope='global',query=''}={}){
 const allAgents=(payload?.agents||[]).filter(row=>validId(row?.id)&&typeof row.name==='string');
 const models=(payload?.models||[]).filter(row=>validId(row?.id)&&typeof row.name==='string'&&(scope!=='domestic'||row.region==='cn'));
 const agentIds=new Set(allAgents.map(row=>row.id)),modelIds=new Set(models.map(row=>row.id));
 const links=(payload?.links||[]).filter(row=>agentIds.has(row?.agentId)&&modelIds.has(row?.modelId));
 const linkedAgents=new Set(links.map(row=>row.agentId));
 const agents=scope==='domestic'?allAgents.filter(row=>linkedAgents.has(row.id)):allAgents;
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
 const counts=new Map();
 for(const {agentId} of data.links)counts.set(agentId,(counts.get(agentId)||0)+1);
 function node(row,kind){
  const selected=selection?.kind===kind&&selection.id===row.id;
  const count=counts.get(row.id),score=scoreText(row);
  const color=row.makerColor?safeColor(row.makerColor):null;
  return '<button type="button" class="amg-node'+(color?' amg-node-tinted':'')+'"'+(color?' style="--amg-maker:'+h(color)+'"':'')+
   ' data-amg-kind="'+kind+'" data-amg-id="'+h(row.id)+'" aria-pressed="'+selected+'">'+
   '<strong>'+h(row.name)+'</strong>'+
   (kind==='agent'&&count?'<span class="amg-count" aria-label="'+h(count)+' 款原生支持模型">'+h(count)+'</span>':
    score?'<span class="amg-score" title="'+h(row.metricName||'榜单分数')+'">'+h(score)+'</span>':'')+'</button>';
 }
 const groups=groupAgentModelsByMaker(data.models).map(group=>
  '<div class="amg-group" data-amg-group="'+h(group.maker)+'" style="--amg-maker:'+h(group.color)+'">'+
  '<div class="amg-stack">'+group.models.map(row=>node(row,'model')).join('')+'</div>'+
  '<span class="amg-group-label">'+h(group.label)+'</span></div>');
 return '<div class="amg-column amg-agents" role="group" aria-label="Agent 平台">'+data.agents.map(row=>node(row,'agent')).join('')+'</div>'+
  '<svg class="amg-links-svg" aria-hidden="true"></svg>'+
  '<div class="amg-column amg-models" role="group" aria-label="AI 模型">'+groups.join('')+'</div>';
}
function graphSummary(data,selection){
 if(!selection)return '';
 const agent=selection.kind==='agent';
 const row=(agent?data.agents:data.models).find(row=>row.id===selection.id);
 if(!row)return '';
 const count=agentModelSelectedLinks(data,selection).length;
 const url=safeUrl(agent?row.url:row.sourceUrl);
 return '<span><strong>'+h(row.name)+'</strong> · '+h(agent?'支持 '+count+' 款':count+' 个平台')+'</span>'+
  (url?'<a href="'+h(url)+'" target="_blank" rel="noopener noreferrer">官网 ↗</a>':'')+
  '<button type="button" data-amg-clear>清除选择</button>';
}
export function renderAgentModelGraph(payload,{scope='global',query='',selection=null}={}){
 scope=scope==='domestic'?'domestic':'global';
 const data=filterAgentModelGraph(payload,{scope,query});
 return '<section class="agent-model-graph" data-agent-model-graph data-amg-scope="'+scope+'" data-amg-payload="'+h(JSON.stringify(payload||emptyData()))+'" aria-label="模型与 Agent 平台支持关系">'+
  '<header class="amg-header"><h2>模型与 Agent 平台支持关系</h2><div class="amg-scopes" role="group" aria-label="模型范围">'+
  '<button type="button" data-amg-scope="global" aria-pressed="'+(scope==='global')+'">全球模型（含国模）</button><button type="button" data-amg-scope="domestic" aria-pressed="'+(scope==='domestic')+'">国模</button></div>'+
  '<input class="amg-search" type="search" data-amg-search aria-label="搜索平台或模型" placeholder="搜索平台或模型" value="'+h(query)+'" maxlength="80"></header>'+
  '<p class="amg-status" data-amg-status role="status" hidden></p>'+
  '<div class="amg-canvas" data-amg-canvas>'+graphNodes(data,selection)+'</div>'+
  '<p class="amg-empty" data-amg-empty '+(data.agents.length||data.models.length?'hidden':'')+'>当前范围没有匹配的平台或模型。</p>'+
  '<div class="amg-summary" data-amg-summary role="status">'+graphSummary(data,selection)+'</div></section>';
}

export function mountAgentModelGraph(root,{fetchImpl=request}={}){
 const panel=root?.matches?.('[data-agent-model-graph]')?root:root?.querySelector('[data-agent-model-graph]');
 if(!panel)return ()=>{};
 const doc=panel.ownerDocument,view=doc.defaultView;
 const canvas=panel.querySelector('[data-amg-canvas]'),summary=panel.querySelector('[data-amg-summary]'),status=panel.querySelector('[data-amg-status]');
 const search=panel.querySelector('[data-amg-search]');
 const nodeKey=node=>node?.dataset.amgKind?{kind:node.dataset.amgKind,id:node.dataset.amgId}:null;
 let payload;
 try{payload=JSON.parse(panel.dataset.amgPayload);}catch{payload=emptyData();}
 let scope=panel.dataset.amgScope==='domestic'?'domestic':'global',selection=nodeKey(canvas.querySelector('[aria-pressed="true"]')),hovered=null;
 const cache=new Map([[scope,payload]]);
 let data=filterAgentModelGraph(payload,{scope,query:search.value}),frame=null,disposed=false,pending=null;
 const buttons=()=>[...canvas.querySelectorAll('[data-amg-kind]')];

 // Keep the buttons and paths in place while previewing to preserve focus and pointer targets.
 function highlight(){
  const current=selection||hovered;
  const related=new Set();
  for(const path of canvas.querySelectorAll('.amg-link')){
   const active=current&&path.dataset[current.kind+'Id']===current.id;
   path.classList.toggle('is-ambient',!current);
   path.classList.toggle('is-active',Boolean(active));
   path.classList.toggle('is-muted',Boolean(current&&!active));
   if(active)related.add(current.kind==='agent'?path.dataset.modelId:path.dataset.agentId);
  }
  for(const button of buttons()){
   const {kind,id}=nodeKey(button);
   const self=current?.kind===kind&&current.id===id;
   const connected=current?.kind!==kind&&related.has(id);
   button.classList.toggle('is-selected',Boolean(selection&&self));
   button.classList.toggle('is-preview',Boolean(!selection&&self));
   button.classList.toggle('is-connected',connected);
   button.classList.toggle('is-dimmed',Boolean(current&&!connected&&!self));
   button.setAttribute('aria-pressed',String(Boolean(selection&&self)));
  }
 }
 function draw(){
  const svg=canvas.querySelector('.amg-links-svg'),rect=canvas.getBoundingClientRect();
  if(!rect.width||!rect.height){svg.replaceChildren();return;}
  svg.setAttribute('viewBox','0 0 '+rect.width+' '+rect.height);
  const bounds={agent:new Map(),model:new Map()};
  for(const node of buttons())bounds[node.dataset.amgKind].set(node.dataset.amgId,node.getBoundingClientRect());
  const colors=new Map(data.models.map(model=>[model.id,safeColor(model.makerColor)]));
  const paths=doc.createDocumentFragment();
  for(const {agentId,modelId} of data.links){
   const a=bounds.agent.get(agentId),b=bounds.model.get(modelId);
   if(!a||!b)continue;
   const x1=a.right-rect.left,y1=a.top+a.height/2-rect.top,x2=b.left-rect.left,y2=b.top+b.height/2-rect.top;
   const mid=(x1+x2)/2;
   const path=doc.createElementNS('http://www.w3.org/2000/svg','path');
   path.setAttribute('class','amg-link');
   path.setAttribute('d','M '+x1+' '+y1+' C '+mid+' '+y1+', '+mid+' '+y2+', '+x2+' '+y2);
   path.dataset.agentId=agentId;path.dataset.modelId=modelId;
   path.setAttribute('stroke',colors.get(modelId));
   paths.append(path);
  }
  svg.replaceChildren(paths);
  highlight();
 }
 function schedule(){
  if(!disposed&&frame===null)frame=view.requestAnimationFrame(()=>{frame=null;draw();});
 }
 function paint(){
  const focusKey=nodeKey(doc.activeElement);
  hovered=null;
  data=filterAgentModelGraph(payload,{scope,query:search.value});
  if(selection&&!(selection.kind==='agent'?data.agents:data.models).some(row=>row.id===selection.id))selection=null;
  canvas.innerHTML=graphNodes(data,selection);
  summary.innerHTML=graphSummary(data,selection);
  panel.querySelector('[data-amg-empty]').hidden=Boolean(data.agents.length||data.models.length||!status.hidden);
  panel.dataset.amgScope=scope;
  for(const button of panel.querySelectorAll('.amg-scopes button'))button.setAttribute('aria-pressed',String(button.dataset.amgScope===scope));
  draw();
  if(focusKey)buttons().find(node=>node.dataset.amgKind===focusKey.kind&&node.dataset.amgId===focusKey.id)?.focus({preventScroll:true});
 }
 async function loadScope(refresh=false){
  const controller=new AbortController();
  pending=controller;
  try{
   const response=await fetchImpl(queryPath(endpoint,{scope}),{signal:controller.signal});
   if(disposed||pending!==controller)return;
   if(refresh)cache.clear();
   cache.set(scope,response);payload=response;status.hidden=true;paint();
  }catch{
   if(disposed||pending!==controller||refresh)return;
   status.textContent='暂时无法读取关系，请切换范围重试。';
  }finally{if(pending===controller)pending=null;}
 }
 function synchronize(){if(!pending)void loadScope(true);}
 function changeScope(next){
  if(next===scope)return;
  pending?.abort();pending=null;scope=next;selection=null;
  status.hidden=cache.has(scope);
  if(!status.hidden)status.textContent='正在读取支持关系…';
  payload=cache.get(scope)||emptyData();
  paint();
  if(!cache.has(scope))void loadScope();
 }
 function select(next){
  selection=next;hovered=null;
  summary.innerHTML=graphSummary(data,selection);
  highlight();
 }
 function click(event){
  const scopeButton=event.target.closest('button[data-amg-scope]');
  if(scopeButton){changeScope(scopeButton.dataset.amgScope);return;}
  const node=event.target.closest('[data-amg-kind]');
  if(node){select(toggleAgentModelSelection(selection,node.dataset.amgKind,node.dataset.amgId));return;}
  if(event.target.closest('[data-amg-clear]')||canvas.contains(event.target))select(null);
 }
 function preview(event){
  if(selection||event.pointerType==='touch'||!event.target.matches('[data-amg-kind]'))return;
  hovered=event.type==='pointerenter'||event.type==='focusin'?nodeKey(event.target):null;
  highlight();
 }
 function keydown(event){
  if(event.key==='Escape'&&(selection||hovered)){event.preventDefault();select(null);}
 }
 const listeners=new view.AbortController(),{signal}=listeners;
 for(const type of ['pointerenter','pointerleave','focusin','focusout'])canvas.addEventListener(type,preview,{capture:true,signal});
 panel.addEventListener('amg-ranking-sync',synchronize,{signal});
 panel.addEventListener('click',click,{signal});
 search.addEventListener('input',paint,{signal});
 panel.addEventListener('keydown',keydown,{signal});
 view.addEventListener('resize',schedule,{signal});
 const observer=view.ResizeObserver?new view.ResizeObserver(schedule):null;
 observer?.observe(canvas);
 doc.fonts?.ready.then(schedule);
 draw();
 return ()=>{
  disposed=true;pending?.abort();observer?.disconnect();listeners.abort();
  if(frame!==null)view.cancelAnimationFrame(frame);
 };
}

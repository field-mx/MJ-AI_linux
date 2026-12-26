import {h} from './shared-ui.js';
import {LEGACY_DEFAULT_USED_MODELS,WORK_MODEL_CATALOG,WORK_MODEL_LIMIT,normalizeUsedModels,uniqueModelCompanies} from './work-models-catalog.js';

function logo({label,logoUrl},decorative=false){
 return `<img class="work-model-logo" src="${h(logoUrl)}" width="20" height="20" alt="${decorative?'':h(label)}" title="${h(label)}">`;
}

export function renderWorkModelLogos(usedModels){
 const companies=uniqueModelCompanies(usedModels?.length?usedModels:LEGACY_DEFAULT_USED_MODELS);
 const extra=companies.slice(4);
 return `<span class="works-card-model-logos" role="group" aria-label="所用模型公司">${companies.slice(0,4).map(entry=>logo(entry)).join('')}${extra.length?`<span class="work-model-more" title="${h(extra.map(entry=>entry.label).join('、'))}">+${h(extra.length)}</span>`:''}</span>`;
}

export function renderWorkModelList(usedModels){
 const models=normalizeUsedModels(usedModels?.length?usedModels:LEGACY_DEFAULT_USED_MODELS);
 const companies=new Map(uniqueModelCompanies(models).map(item=>[item.company,item]));
 return `<div class="work-model-list" data-work-model-list><h2>所用模型</h2><ul>${models.map(({company,model})=>{
  const entry=companies.get(company);
  return `<li>${logo(entry,true)}<span>${h(entry.label)} · <strong>${h(model)}</strong></span></li>`;
 }).join('')}</ul></div>`;
}

const groups=WORK_MODEL_CATALOG.filter(group=>group.models.length);
const selectedIndex=(list,company,name)=>list.findIndex(item=>item.company===company&&item.model.toLowerCase()===name.toLowerCase());

function selectedChips(models){
 if(!models.length)return '<span class="work-model-empty">请至少选择一个模型</span>';
 const companies=new Map(uniqueModelCompanies(models).map(item=>[item.company,item]));
 return models.map(({company,model},index)=>{
  const entry=companies.get(company);
  return `<button type="button" class="work-model-chip" data-work-model-remove="${h(index)}" aria-label="移除 ${h(entry.label)} · ${h(model)}">
   ${logo(entry,true)}<span>${h(model)}</span><span aria-hidden="true">×</span>
  </button>`;
 }).join('');
}

const catalog=groups.flatMap(group=>group.models.map(model=>({company:group.company,label:group.label,logoUrl:group.logoUrl,model})));
const quickNames=['GPT-5','Claude 4.5 Sonnet','DeepSeek-R1','GPT-6.2 Astra','o3'];
const quick=quickNames.map(name=>catalog.find(entry=>entry.model===name)).filter(Boolean);
const compact=text=>text.toLowerCase().replace(/[\s._/-]+/gu,'');
export function searchWorkModels(query,provider=''){
 const needle=compact(query);
 return catalog.filter(item=>(!provider||item.company===provider)&&compact(item.label+' '+item.model).includes(needle));
}
function quickOptions(models){
 return quick.map(item=>`<button type="button" class="work-model-chip" data-work-model-option="${h(item.model)}"
  aria-pressed="${selectedIndex(models,item.company,item.model)>=0}">${logo(item,true)}${h(item.model)}</button>`).join('');
}
export function renderWorkModelsPicker(work){
 const models=work?normalizeUsedModels(work.usedModels?.length?work.usedModels:LEGACY_DEFAULT_USED_MODELS):[];
 return `<fieldset class="work-model-picker" data-work-models-picker data-models="${h(JSON.stringify(models))}" aria-describedby="work-model-error">
  <legend>所用 AI 模型（必填，可多选）</legend>
  <div class="work-model-row work-model-quick" role="group" aria-label="常用模型">${quickOptions(models)}</div>
  <div class="work-model-command">
   <input data-work-model-search role="combobox" aria-label="搜索模型或公司" aria-expanded="false" aria-autocomplete="list"
    aria-controls="work-model-results" autocomplete="off" spellcheck="false" placeholder="搜索模型或公司">
   <div class="work-model-menu" hidden>
    <div class="work-model-filters" role="group" aria-label="按模型公司筛选">
     <button type="button" data-work-model-all aria-current="true">全部</button>
     ${groups.map(group=>`<button type="button" data-work-model-tab="${h(group.company)}" aria-current="false">${h(group.label)}</button>`).join('')}
    </div>
    <div id="work-model-results" role="listbox" aria-label="匹配模型" aria-multiselectable="true"></div>
    <p role="status" data-model-empty hidden>无匹配模型，可在下方补充</p>
   </div>
  </div>
  <div class="work-model-row" data-work-model-selected aria-label="已选模型" aria-live="polite">${selectedChips(models)}</div>
  <p id="work-model-error" role="alert" data-work-model-error></p>
  <details class="work-model-other">
   <summary>补充其他模型</summary>
   <div class="work-model-custom">
    <select aria-label="自定义模型公司" data-work-model-company>${WORK_MODEL_CATALOG.map(group=>
     `<option value="${h(group.company)}"${group.company==='Local'?' selected':''}>${h(group.label)}</option>`).join('')}</select>
    <input id="work-model-name" aria-label="自定义模型名称" data-work-model-name maxlength="80" autocomplete="off" placeholder="输入模型名称">
    <button type="button" data-work-model-add class="secondary-button">添加</button>
   </div>
  </details>
 </fieldset>`;
}

export function mountWorkModelsPicker(container,signal){
 const root=container.querySelector('[data-work-models-picker]');
 if(!root)return;
 const models=JSON.parse(root.dataset.models);
 root.removeAttribute('data-models');
 const selected=root.querySelector('[data-work-model-selected]');
 const error=root.querySelector('[data-work-model-error]');
 const company=root.querySelector('[data-work-model-company]');
 const input=root.querySelector('[data-work-model-name]');
 const search=root.querySelector('[data-work-model-search]');
 const command=root.querySelector('.work-model-command');
 const menu=root.querySelector('.work-model-menu');
 const list=root.querySelector('[role=listbox]');
 const empty=root.querySelector('[data-model-empty]');
 const quickButtons=[...root.querySelectorAll('[data-work-model-option]')];
 const filters=[...root.querySelectorAll('.work-model-filters button')];
 let provider='',items=[],active=-1;
 const chosen=item=>selectedIndex(models,item.company,item.model)>=0;
 function highlight(index){
  list.children[active]?.removeAttribute('data-active');
  active=index;
  const row=list.children[index];
  if(!row){search.removeAttribute('aria-activedescendant');return;}
  row.dataset.active='';
  search.setAttribute('aria-activedescendant',row.id);
  const rect=row.getBoundingClientRect(),box=list.getBoundingClientRect();
  if(rect.bottom>box.bottom)list.scrollTop+=rect.bottom-box.bottom;
  else if(rect.top<box.top)list.scrollTop-=box.top-rect.top;
 }
 function open(){
  menu.hidden=false;
  search.setAttribute('aria-expanded','true');
  items=searchWorkModels(search.value,provider);
  list.innerHTML=items.map((item,i)=>`<div role="option" id="work-model-result-${i}" data-model-index="${i}"
   aria-selected="${chosen(item)}">${logo(item,true)}<span>${h(item.model)}</span><small>${h(item.label)}</small></div>`).join('');
  empty.hidden=items.length>0;
  list.scrollTop=0;
  highlight(-1);
 }
 function close(){
  menu.hidden=true;
  search.setAttribute('aria-expanded','false');
  search.removeAttribute('aria-activedescendant');
 }
 function refresh(){
  error.textContent='';
  root.removeAttribute('aria-invalid');
  selected.innerHTML=selectedChips(models);
  quickButtons.forEach((button,i)=>button.setAttribute('aria-pressed',String(chosen(quick[i]))));
  items.forEach((item,i)=>list.children[i].setAttribute('aria-selected',String(chosen(item))));
  root.dispatchEvent(new Event('input',{bubbles:true}));
 }
 function toggle({company,model}){
  const index=selectedIndex(models,company,model);
  if(index>=0)models.splice(index,1);
  else if(models.length>=WORK_MODEL_LIMIT){
   error.textContent='最多选择 '+WORK_MODEL_LIMIT+' 个模型';
   return false;
  }else models.push({company,model});
  refresh();
  return true;
 }
 function addCustom(){
  const [item]=normalizeUsedModels([{company:company.value,model:input.value}]);
  if(!item)error.textContent='请输入模型名称';
  else if(chosen(item))error.textContent='已选择该模型';
  else if(toggle(item))input.value='';
  input.focus();
 }
 function validate(){
  if(models.length)return true;
  root.setAttribute('aria-invalid','true');
  error.textContent='请至少选择一个本案例使用的模型';
  search.focus({preventScroll:true});
  root.scrollIntoView({block:'center'});
  return false;
 }
 search.addEventListener('focus',open,{signal});
 search.addEventListener('click',()=>{if(menu.hidden)open();},{signal});
 search.addEventListener('input',open,{signal});
 command.addEventListener('focusout',event=>{if(!command.contains(event.relatedTarget))close();},{signal});
 menu.addEventListener('mousedown',event=>{if(event.target.closest('[role=option],button'))event.preventDefault();},{signal});
 root.addEventListener('click',event=>{
  const row=event.target.closest('[data-model-index]');
  if(row){
   const index=Number(row.dataset.modelIndex);
   toggle(items[index]);highlight(index);
   return;
  }
  const button=event.target.closest('button');
  if(!button)return;
  if(filters.includes(button)){
   provider=button.dataset.workModelTab||'';
   filters.forEach(item=>item.setAttribute('aria-current',String(item===button)));
   search.focus({preventScroll:true});open();
  }else if(quickButtons.includes(button))toggle(quick[quickButtons.indexOf(button)]);
  else if(button.hasAttribute('data-work-model-remove')){
   const index=Number(button.dataset.workModelRemove);
   toggle(models[index]);
   (selected.querySelectorAll('button')[Math.min(index,models.length-1)]||search).focus();
  }else if(button.hasAttribute('data-work-model-add'))addCustom();
 },{signal});
 root.addEventListener('keydown',event=>{
  if(event.isComposing||event.keyCode===229)return;
  if(event.target===input&&event.key==='Enter'){
   event.preventDefault();addCustom();return;
  }
  if(event.target!==search)return;
  if(event.key==='Escape'&&!menu.hidden){
   event.preventDefault();event.stopPropagation();close();return;
  }
  if(!['ArrowDown','ArrowUp','Enter'].includes(event.key))return;
  event.preventDefault();
  if(menu.hidden)open();
  const size=items.length;
  if(!size)return;
  if(event.key==='Enter'){
   if(active<0)highlight(0);
   toggle(items[active]);
  }else if(event.key==='ArrowDown')highlight((active+1)%size);
  else highlight(active<=0?size-1:active-1);
 },{signal});
 root.form.addEventListener('click',event=>{
  if(event.target.closest('[data-submit-mode]')&&!validate())event.preventDefault();
 },{signal});
 return {models,validate};
}

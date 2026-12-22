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

function modelOptions(group,models){
 return group.models.map(name=>`<button type="button" class="work-model-chip" data-work-model-option="${h(name)}" aria-pressed="${selectedIndex(models,group.company,name)>=0}">${h(name)}</button>`).join('');
}

export function renderWorkModelsPicker(work){
 const models=work?normalizeUsedModels(work.usedModels?.length?work.usedModels:LEGACY_DEFAULT_USED_MODELS):[];
 const active=groups.find(entry=>entry.company===models[0]?.company)||groups[0];
 return `<fieldset class="work-model-picker" data-work-models-picker data-models="${h(JSON.stringify(models))}" tabindex="-1" aria-describedby="work-model-error">
  <legend>所用 AI 模型（必填，可多选）</legend>
  <div class="work-model-row" data-work-model-selected aria-label="已选模型" aria-live="polite">${selectedChips(models)}</div>
  <p id="work-model-error" role="alert" data-work-model-error></p>
  <div class="work-model-tabs" role="tablist" aria-label="模型公司">${groups.map((group,i)=>`<button type="button" role="tab"
    id="work-model-tab-${h(i)}" data-work-model-tab="${h(group.company)}" aria-controls="work-model-options" aria-selected="${group===active}" tabindex="${group===active?'0':'-1'}">
    ${logo(group,true)}${h(group.label)}
   </button>`).join('')}</div>
  <div class="work-model-row" id="work-model-options" role="tabpanel" aria-labelledby="work-model-tab-${h(groups.indexOf(active))}">${modelOptions(active,models)}</div>
  <div class="work-model-custom">
   <label for="work-model-name">其他/新模型补充</label>
   <select aria-label="自定义模型公司" data-work-model-company>${WORK_MODEL_CATALOG.map(group=>
    `<option value="${h(group.company)}"${group.company==='Local'?' selected':''}>${h(group.label)}</option>`).join('')}</select>
   <input id="work-model-name" data-work-model-name maxlength="80" autocomplete="off" placeholder="输入模型名称">
   <button type="button" data-work-model-add class="secondary-button">添加</button>
  </div>
 </fieldset>`;
}

export function mountWorkModelsPicker(container,signal){
 const root=container.querySelector('[data-work-models-picker]');
 if(!root)return;
 const models=JSON.parse(root.dataset.models);
 root.removeAttribute('data-models');
 const tabs=[...root.querySelectorAll('[data-work-model-tab]')];
 const panel=root.querySelector('[role="tabpanel"]');
 const selected=root.querySelector('[data-work-model-selected]');
 const error=root.querySelector('[data-work-model-error]');
 const company=root.querySelector('[data-work-model-company]');
 const input=root.querySelector('[data-work-model-name]');
 let active=groups[tabs.findIndex(tab=>tab.getAttribute('aria-selected')==='true')];

 function selectTab(tab){
  active=groups[tabs.indexOf(tab)];
  for(const item of tabs){
   item.tabIndex=item===tab?0:-1;
   item.setAttribute('aria-selected',String(item===tab));
  }
  panel.setAttribute('aria-labelledby',tab.id);
  panel.innerHTML=modelOptions(active,models);
  if(!input.value.trim())company.value=active.company;
  tab.focus({preventScroll:true});
  tab.scrollIntoView({block:'nearest',inline:'nearest'});
 }
 function refresh(){
  error.textContent='';
  root.removeAttribute('aria-invalid');
  selected.innerHTML=selectedChips(models);
  for(const option of panel.querySelectorAll('[data-work-model-option]')){
   option.setAttribute('aria-pressed',String(selectedIndex(models,active.company,option.dataset.workModelOption)>=0));
  }
 }
 function add(item){
  if(models.length>=WORK_MODEL_LIMIT){
   error.textContent='最多选择 '+WORK_MODEL_LIMIT+' 个模型';
   return false;
  }
  models.push(item);
  refresh();
  return true;
 }
 function addCustom(){
  const [item]=normalizeUsedModels([{company:company.value,model:input.value}]);
  if(!item)error.textContent='请输入模型名称';
  else if(selectedIndex(models,item.company,item.model)>=0)error.textContent='已选择该模型';
  else if(add(item))input.value='';
  input.focus();
 }
 function validate(){
  if(models.length)return true;
  root.setAttribute('aria-invalid','true');
  error.textContent='请至少选择一个本案例使用的模型';
  root.focus({preventScroll:true});
  root.scrollIntoView({block:'center'});
  return false;
 }
 root.addEventListener('click',event=>{
  const button=event.target.closest('button');
  if(!button)return;
  const {workModelTab,workModelOption,workModelRemove}=button.dataset;
  if(workModelTab)selectTab(button);
  else if(workModelOption){
   const index=selectedIndex(models,active.company,workModelOption);
   if(index<0)add({company:active.company,model:workModelOption});
   else{models.splice(index,1);refresh();}
  }else if(workModelRemove!==undefined){
   const index=Number(workModelRemove);
   models.splice(index,1);
   refresh();
   (selected.querySelectorAll('button')[Math.min(index,models.length-1)]||tabs[groups.indexOf(active)]).focus();
  }else if(button.hasAttribute('data-work-model-add'))addCustom();
 },{signal});
 root.addEventListener('keydown',event=>{
  if(event.isComposing)return;
  if(event.target===input&&event.key==='Enter'){
   event.preventDefault();
   addCustom();
   return;
  }
  const index=tabs.indexOf(event.target);
  if(index<0)return;
  const next={ArrowLeft:(index+tabs.length-1)%tabs.length,ArrowRight:(index+1)%tabs.length,Home:0,End:tabs.length-1};
  if(!Object.hasOwn(next,event.key))return;
  event.preventDefault();
  selectTab(tabs[next[event.key]]);
 },{signal});
 root.form.addEventListener('click',event=>{
  if(event.target.closest('[data-submit-mode]')&&!validate())event.preventDefault();
 },{signal});
 return {models,validate};
}

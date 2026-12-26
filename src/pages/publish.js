import {h,button,categoryLabels} from '../modules/shared-ui.js';
import {readDraftReferences,renderDraftReferences} from '../modules/task-source-references.js';
import {animateNumber,mountDayPicker,showFieldHint} from '../modules/compose-primitives.js';
import {beijingTaskDay,deadlinePresets} from '../modules/task-deadline.js';

const amounts=[200,500,1000,3000];
const categories=Object.entries(categoryLabels).filter(([id])=>id!=='unknown').map(([id,name])=>({id,name}));

function chips(title,name,options,value){
 return `<fieldset class="task-pick"><legend>${h(title)}</legend>
  <div class="task-chip-strip">${options.map(option=>`<label>
   <input type="radio" name="${h(name)}" value="${h(option.id)}" ${value===option.id?'checked':''}>
   <span>${h(option.name)}</span></label>`).join('')}</div>
 </fieldset>`;
}
function deadlineField(value){
 const options=deadlinePresets.map(([key,label])=>[value===label?value:key,label]);
 if(['今天','一个月内'].includes(value))options.push([value,value]);
 const exact=Boolean(value&&!options.some(([key])=>key===value));
 return `<fieldset class="task-pick"><legend>期望交付</legend>
  <input name="deadline" type="hidden" value="${h(value)}">
  <div class="task-chip-line">
   ${options.map(([key,label])=>`<button type="button" data-task-deadline="${h(key)}" aria-pressed="${key===value}">${h(label)}</button>`).join('')}
   <button type="button" data-task-date aria-pressed="${exact}" aria-label="${exact?'指定日期 '+h(value):'指定日期'}">
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4m8-4v4"/></svg>
    <span data-day-label>${exact?h(value):'指定日期'}</span>
   </button>
  </div>
 </fieldset>`;
}
function tagChips(tags){
 return tags.map((tag,index)=>`<button type="button" data-task-tag-remove="${index}" aria-label="移除标签 ${h(tag)}"><span>#${h(tag)}</span><span aria-hidden="true">×</span></button>`).join('');
}
function notes(context){
 if(!context)return '';
 return `<details class="task-notes"><summary>个人备注 <small>仅自己可见</small></summary>
  <label>我的目标<textarea name="journeyGoal" maxlength="500">${h(context.goal)}</textarea></label>
  <label>期望交付（一行一项）<textarea name="journeyDeliverables">${h((context.deliverables||[]).join('\n'))}</textarea></label>
  <label>使用与预算约束<input name="journeyBudgetNote" maxlength="200" value="${h(context.constraints?.budgetNote)}"></label>
 </details>`;
}
export async function renderPublish(route,c){
 const d=c.draft,[industries,refs]=await Promise.all([c.get('/api/public/industries'),readDraftReferences(d,c)]);
 const choices=[{id:'',name:'不限行业'},...industries.items];
 if(d.industryId&&!choices.some(item=>item.id===d.industryId))choices.push({id:d.industryId,name:'旧行业（请重新选择）'});
 const tags=d.tags||[];
 return `<header class="rd-heading task-compose-heading"><h1>发布任务</h1></header>
 <form id="publish-form" class="rd-publish-form" novalidate>
  <div class="task-writing">
   <input name="title" aria-label="任务标题" required maxlength="80" value="${h(d.title)}" placeholder="任务标题">
   <textarea name="description" aria-label="具体要求" required maxlength="2000" rows="4" placeholder="写下具体要求、期望交付和验收方式…">${h(d.description)}</textarea>
  </div>
  ${chips('所属行业','industryId',choices,d.industryId||'')}
  ${chips('任务类型','category',categories,d.category)}
  <fieldset class="task-pick"><legend>预算</legend>
   <div class="task-budget-row">
    <label class="task-amount"><span aria-hidden="true">¥</span>
     <input name="budget" aria-label="预算（元）" type="number" inputmode="decimal" required min="1" max="1000000" step="0.01" value="${h(d.budget)}" placeholder="输入金额">
     <span aria-hidden="true" data-budget-number hidden></span>
    </label>
    <div class="task-chip-line">${amounts.map(n=>`<button type="button" data-task-budget="${n}" aria-pressed="${Number(d.budget)===n}">¥${n}</button>`).join('')}</div>
   </div>
  </fieldset>
  ${deadlineField(d.deadline)}
  <div class="task-skills">
   <label for="task-tag-input">技能标签</label>
   <input name="tags" type="hidden" value="${h(tags.join('，'))}">
   <div class="task-tag-line">
    <span data-task-tag-list aria-live="polite">${tagChips(tags)}</span>
    <input id="task-tag-input" autocomplete="off" enterkeyhint="done" placeholder="# 输入标签，回车添加">
   </div>
  </div>
  ${refs.length?renderDraftReferences(refs):''}
  ${notes(d.journeyContext)}
  <div class="rd-action-row task-submit-row">
   <span id="draft-save-status">${d.ownerId&&!c.draftSaveFailed?'已保存':''}</span>
   ${button('取消','cancel-publish','','text-button')}
   ${button('存草稿','save-draft','','text-button')}
   <button class="primary-button" id="publish-submit" type="submit">发布任务</button>
  </div>
 </form>`;
}

export function pendingTaskTags(tags,raw){
 const result=[...tags];
 for(const word of raw.split(/[,，、]/)){
  const tag=word.trim().replace(/^#+/,'').trim();
  if(tag&&!result.includes(tag))result.push(tag);
 }
 return result;
}
const controllers=new WeakMap();
export function showPublishError(form,errors){
 const [name,message]=Object.entries(errors)[0];
 const selector={tags:'#task-tag-input',deadline:'[data-task-date]',category:'[name=category]',industryId:'[name=industryId]'}[name];
 const field=selector?form.querySelector(selector):form.elements.namedItem(name);
 if(field)controllers.get(form)?.hint(field,message);
}

export function mountPublish(content,c){
 const form=content.querySelector('#publish-form'),{signal}=c.abort;
 if(!form||signal.aborted)return;
 const view=form.ownerDocument.defaultView,opts={signal};
 const {budget,deadline,description,tags:stored}=form.elements;
 const tagField=form.querySelector('#task-tag-input'),tagList=form.querySelector('[data-task-tag-list]');
 const exact=form.querySelector('[data-task-date]'),display=form.querySelector('[data-budget-number]');
 const reduced=()=>view.matchMedia('(prefers-reduced-motion: reduce)').matches;
 let tags=[...(c.draft.tags||[])],clearHint,clearTimer,stopAmount,picker;
 if(c.draftNotice){c.toast(c.draftNotice);c.draftNotice=null;}
 function hint(field,message){
  clearHint?.();
  const anchor=field===budget?field.closest('.task-budget-row'):field.type==='radio'?field.parentElement:field;
  field.setAttribute('aria-invalid','true');
  field.focus({preventScroll:true});
  anchor.scrollIntoView({block:'center',inline:'nearest',behavior:reduced()?'instant':'smooth'});
  const avoid=field===budget?field.closest('fieldset').querySelector('legend'):null;
  const close=showFieldHint(field,message,{signal,anchor,preferAbove:field===budget,avoid});
  clearHint=()=>{close();field.removeAttribute('aria-invalid');clearHint=null;};
 }
 controllers.set(form,{hint});
 function emit(field){field.dispatchEvent(new Event('input',{bubbles:true}));}
 function syncChips(selector,match){
  for(const chip of form.querySelectorAll(selector))chip.setAttribute('aria-pressed',String(match(chip)));
 }
 function syncBudget(){
  syncChips('[data-task-budget]',chip=>Number(budget.value)===Number(chip.dataset.taskBudget));
 }
 function stopRoll(){
  stopAmount?.();view.clearTimeout(clearTimer);
  display.hidden=true;
 }
 function amount(value){
  stopRoll();
  const old=Number(budget.value)||0;
  budget.value=value;
  emit(budget);
  if(reduced()||old===Number(value))return;
  display.textContent=String(old);
  display.hidden=false;
  stopAmount=animateNumber(display,Number(value),{duration:300,signal});
  clearTimer=view.setTimeout(stopRoll,320);
 }
 function chooseDeadline(value,isDate){
  deadline.value=value;
  syncChips('[data-task-deadline]',chip=>chip.dataset.taskDeadline===value);
  exact.setAttribute('aria-pressed',String(isDate));
  exact.setAttribute('aria-label',isDate?'指定日期 '+value:'指定日期');
  exact.querySelector('[data-day-label]').textContent=isDate?value:'指定日期';
  if(!isDate){delete exact.dataset.value;calendar();}
  emit(deadline);
 }
 function calendar(){
  picker?.();
  picker=mountDayPicker(exact,{value:deadline.value,minDate:beijingTaskDay(),onSelect:value=>chooseDeadline(value,true),signal});
 }
 function paintTags(){
  tagList.innerHTML=tagChips(tags);
  stored.value=tags.join('，');
  emit(stored);
 }
 function addTags(){
  const next=pendingTaskTags(tags,tagField.value);
  if(next.length>8||next.some(tag=>tag.length>30))return hint(tagField,'最多 8 个标签，每个不超过 30 字');
  tags=next;
  tagField.value='';
  paintTags();
 }
 function resizeText(){
  description.style.height='auto';
  description.style.height=description.scrollHeight+'px';
 }
 function revealRadio(radio){
  const strip=radio.closest('.task-chip-strip');
  if(!strip)return;
  const rect=radio.parentElement.getBoundingClientRect(),box=strip.getBoundingClientRect();
  if(rect.left<box.left)strip.scrollLeft-=box.left-rect.left+4;
  else if(rect.right>box.right)strip.scrollLeft+=rect.right-box.right+4;
 }
 function fit(){
  resizeText();
  for(const radio of form.querySelectorAll('input[type=radio]:checked'))revealRadio(radio);
 }
 function keyboardFit(){
  const field=form.ownerDocument.activeElement;
  if(!form.contains(field)||!field.matches('textarea,input:not([type=radio])'))return;
  const vp=view.visualViewport,rect=field.getBoundingClientRect();
  const edge=vp.offsetTop+vp.height-18;
  if(rect.bottom>edge&&rect.height<vp.height-98)view.scrollBy({top:rect.bottom-edge,behavior:'instant'});
 }
 form.addEventListener('input',event=>{
  clearHint?.();
  if(event.target===tagField)stored.value=pendingTaskTags(tags,tagField.value).join('，');
  if(event.target===budget){stopRoll();syncBudget();}
  if(event.target===description)resizeText();
  if(event.target.type==='radio')revealRadio(event.target);
 },opts);
 tagField.addEventListener('keydown',event=>{
  if(event.key!=='Enter'||event.isComposing||event.keyCode===229)return;
  event.preventDefault();addTags();
 },opts);
 budget.addEventListener('focus',stopRoll,opts);
 form.addEventListener('click',event=>{
  const btn=event.target.closest('button');
  if(!btn)return;
  if(btn.dataset.taskBudget)amount(btn.dataset.taskBudget);
  else if(btn.dataset.taskDeadline)chooseDeadline(btn.dataset.taskDeadline,false);
  else if(btn.hasAttribute('data-task-tag-remove')){
   tags.splice(Number(btn.dataset.taskTagRemove),1);
   tagList.innerHTML=tagChips(tags);
   emit(tagField);
   tagField.focus({preventScroll:true});
  }
 },opts);
 view.addEventListener('resize',fit,opts);
 view.visualViewport?.addEventListener('resize',keyboardFit,opts);
 signal.addEventListener('abort',()=>{
  clearHint?.();stopRoll();controllers.delete(form);
 },{once:true});
 calendar();fit();
}

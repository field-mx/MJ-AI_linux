import {h,link,button,date} from '../modules/shared-ui.js';
import {request} from '../modules/api-client.js';
import {communityAvatar} from '../modules/community-avatar.js';

const statusLabels={
 pending:'待作者回应',
 accepted:'已接受 · 沟通中',
 declined:'已婉拒',
 suggest_public:'建议转公开广场',
 converted_public:'已转为公开任务',
 completed:'已完成'
};

export async function renderDirectHelpForm(route,c){
 const targetId=String(route.target||'').trim();
 if(!targetId){
  return `<section class="rd-empty"><h1>请选择需要求助的作者</h1>${link('浏览应用案例',{view:'works'},'secondary-button')}</section>`;
 }
 const workCode=String(route.work||'').trim();
 let creatorPayload;
 try{
  creatorPayload=await c.get('/api/public/creators/'+encodeURIComponent(targetId));
 }catch(error){
  if(error.name==='AbortError')throw error;
  return `<section class="rd-empty" role="status"><h1>${error.status===404?'目标作者不存在或已停用':'读取作者信息失败'}</h1>${link('返回应用案例',{view:'works'},'secondary-button')}</section>`;
 }
 const creator=creatorPayload.creator;
 if(c.user?.id&&creator.id===c.user.id){
  return `<section class="rd-empty"><h1>不能给自己发送定向求助</h1><p>你可以前往「我的求助」查看收到的定向需求。</p>${link('查看我的求助',{view:'my-helps'},'primary-button')}${link('返回个人主页',{view:'creator',id:creator.id},'secondary-button')}</section>`;
 }
 let workTitle='';
 if(workCode){
  try{
   const workPayload=await c.get('/api/public/works/'+encodeURIComponent(workCode));
   workTitle=workPayload?.work?.title||'';
  }catch{}
 }
 const defaultTitle=workTitle?`定制开发：${workTitle}`.slice(0,80):'';
 const defaultDesc=workCode?`参考作品：${workCode}${workTitle?`（${workTitle}）`:''}\n\n我的具体需求场景：\n期望输出与交付标准：`:'';

 return `<section class="direct-help-page" data-direct-help-form>
  <header class="direct-help-head">
   <p class="portal-kicker">私有化定向求助</p>
   <h1>向 ${h(creator.name)} 发起定向求助</h1>
   <p class="direct-help-privacy">仅发送给该作者本人，不会公开展示在任务广场。</p>
  </header>

  <div class="direct-help-target">
   <div class="direct-help-target-avatar">${communityAvatar({...creator,name:creator.name||'作者'})}</div>
   <div class="direct-help-target-info">
    <strong>${h(creator.name)}</strong>
    ${creator.headline?`<p>${h(creator.headline)}</p>`:''}
    ${workCode?`<p class="direct-help-work-ref"><span class="work-code-badge">参考作品：${h(workCode)}</span>${workTitle?` <span>${h(workTitle)}</span>`:''}</p>`:''}
   </div>
  </div>

  <form id="direct-help-form" class="portal-form direct-help-form">
   <input type="hidden" name="targetUserId" value="${h(creator.id)}">
   <input type="hidden" name="workCode" value="${h(workCode)}">
   <label>需求标题（最多 80 字）
    <input name="title" required maxlength="80" value="${h(defaultTitle)}" placeholder="一句话概括你需要定制或解决的问题">
   </label>
   <label>具体需求说明（最多 3000 字）
    <textarea name="description" required rows="7" maxlength="3000" placeholder="说明使用场景、输入数据格式、预期效果或部署环境">${h(defaultDesc)}</textarea>
   </label>
   <div class="form-grid">
    <label>预算（元）
     <input name="budget" type="number" required min="1" max="1000000" step="0.01" value="1500">
    </label>
    <label>期望交付周期
     <select name="deadline" required>
      <option value="今天">今天</option>
      <option value="3 天内">3 天内</option>
      <option value="一周内" selected>一周内</option>
      <option value="一个月内">一个月内</option>
     </select>
    </label>
   </div>
   <p data-direct-help-status role="status"></p>
   <div class="direct-help-actions">
    <button type="submit" class="primary-button">发送私密求助</button>
    ${link('返回作者主页',{view:'creator',id:creator.id},'secondary-button')}
   </div>
  </form>
 </section>`;
}

function renderConsentSection(item,isTarget){
 const consent=item.publicCaseConsent||{};
 const myAgreed=isTarget?Boolean(consent.target):Boolean(consent.requester);
 const peerAgreed=isTarget?Boolean(consent.requester):Boolean(consent.target);
 if(item.publishedCaseId){
  return `<p class="direct-help-consent-done">双方已确认，已脱敏沉淀为作者主页公开案例。</p>`;
 }
 return `<div class="direct-help-consent-box">
  <p class="direct-help-consent-state">公开案例双确认：需求方 ${consent.requester?'已同意':'待确认'} · 作者 ${consent.target?'已同意':'待确认'}</p>
  ${myAgreed
   ?(peerAgreed?'':'<p class="direct-help-hint">你已同意公开脱敏案例，等待对方确认后自动展示到作者主页。</p>')
   :button('同意公开脱敏案例','direct-help-consent-open',`data-id="${h(item.id)}" data-title="${h(item.title)}" data-problem="${h(item.description)}"`,'secondary-button')}
 </div>`;
}

export async function renderMyHelps(route,c){
 const box=route.box==='sent'?'sent':'received';
 const data=await c.get('/api/me/direct-requests',{box:'all'});
 const all=Array.isArray(data?.items)?data.items:[];
 const counts=data?.counts||{sent:0,received:0,pendingReceived:0};
 const items=all.filter(item=>box==='received'?item.targetUserId===c.user?.id:item.requesterId===c.user?.id);

 return `<section class="direct-help-page" data-my-helps data-box="${h(box)}">
  <header class="direct-help-head">
   <div>
    <p class="portal-kicker">私有化任务广场</p>
    <h1>我的求助</h1>
    <p class="direct-help-privacy">所有定向求助仅在发单人与目标作者之间可见，不会出现在公开任务广场。</p>
   </div>
   <div class="direct-help-actions">
    ${link('浏览作者与作品',{view:'works'},'secondary-button')}
   </div>
  </header>

  <nav class="portal-tabs" aria-label="求助收发切换">
   ${link(`我收到的求助（${counts.received}）${counts.pendingReceived?` · ${counts.pendingReceived} 待回应`:''}`,{view:'my-helps',box:'received'},'section-tab'+(box==='received'?' is-active':''))}
   ${link(`我发出的求助（${counts.sent}）`,{view:'my-helps',box:'sent'},'section-tab'+(box==='sent'?' is-active':''))}
  </nav>

  ${items.length?`<div class="direct-help-list">${items.map(item=>{
   const isTarget=box==='received';
   const peer=isTarget?item.requester:item.targetUser;
   return `<article class="direct-help-card" data-direct-request-id="${h(item.id)}">
    <div class="direct-help-card-meta">
     <span class="work-status-pill is-${h(item.status)}">${h(statusLabels[item.status]||item.status)}</span>
     ${item.workCode?`<span class="work-code-badge">${h(item.workCode)}</span>`:''}
     <span class="direct-help-budget">预算 ¥${h(item.budget)} · ${h(item.deadline)}</span>
     <time>${h(date(item.updatedAt||item.createdAt))}</time>
    </div>
    <h2>${h(item.title)}</h2>
    <p class="direct-help-peer">${isTarget?'来自':'发送给'}：<strong>${h(peer?.name||'平台成员')}</strong></p>
    <p class="direct-help-desc">${h(item.description)}</p>
    ${item.responseNote?`<p class="direct-help-note">作者回应：${h(item.responseNote)}</p>`:''}
    <div class="direct-help-card-actions">
     ${isTarget&&item.status==='pending'?`
      ${button('接受并开聊','direct-help-accept',`data-id="${h(item.id)}"`,'primary-button')}
      ${button('婉拒','direct-help-decline',`data-id="${h(item.id)}"`,'secondary-button')}
      ${button('建议转公开任务广场','direct-help-suggest-public',`data-id="${h(item.id)}"`,'secondary-button')}
     `:''}
     ${item.status==='accepted'&&item.roomId?`
      ${link('进入 1v1 沟通',{view:'rooms',room:item.roomId},'primary-button')}
      ${button('标记已完成','direct-help-complete',`data-id="${h(item.id)}"`,'secondary-button')}
     `:''}
     ${!isTarget&&['pending','declined','suggest_public'].includes(item.status)?`
      ${button('一键转为公开任务广场招募','direct-help-convert-public',`data-id="${h(item.id)}"`,'primary-button')}
     `:''}
     ${item.status==='converted_public'&&item.publicDemandId?link('查看公开任务',{view:'task',id:item.publicDemandId},'secondary-button'):''}
    </div>
    ${item.status==='completed'?renderConsentSection(item,isTarget):''}
   </article>`;
  }).join('')}</div>`:`<div class="rd-empty"><strong>${box==='received'?'暂未收到定向求助':'暂未发出定向求助'}</strong><p>${box==='received'?'完善个人 IP 主页与作品后，需求方可直接向你发起私密定制求助。':'你可以在作者主页或作品详情页点击「找他求助」，发起一对一私密需求。'}</p>${link('浏览应用案例',{view:'works'},'secondary-button')}</div>`}
 </section>`;
}

export async function handleDirectRequestAction(a,c){
 const action=a.dataset.action;
 if(!action?.startsWith('direct-help-'))return false;
 const id=a.dataset.id;
 if(!id)return true;

 if(action==='direct-help-accept'||action==='direct-help-decline'||action==='direct-help-suggest-public'){
  const mode=action==='direct-help-accept'?'accept':action==='direct-help-decline'?'decline':'suggest_public';
  if(a.disabled)return true;
  a.disabled=true;
  try{
   const res=await request('/api/me/direct-requests/'+encodeURIComponent(id)+'/respond',{
    method:'POST',
    body:JSON.stringify({action:mode})
   });
   c.toast(mode==='accept'?'已接受求助并开启 1v1 沟通':mode==='decline'?'已婉拒该求助':'已建议需求方转为公开任务');
   if(mode==='accept'&&res.room?.id)await c.navigate({view:'rooms',room:res.room.id});
   else await c.navigate(c.route,{replace:true,force:true});
  }finally{a.disabled=false;}
  return true;
 }

 if(action==='direct-help-complete'){
  if(a.disabled)return true;
  a.disabled=true;
  try{
   await request('/api/me/direct-requests/'+encodeURIComponent(id)+'/complete',{method:'POST',body:JSON.stringify({})});
   c.toast('已标记完成，双方同意后可沉淀为公开案例');
   await c.navigate(c.route,{replace:true,force:true});
  }finally{a.disabled=false;}
  return true;
 }

 if(action==='direct-help-convert-public'){
  if(a.disabled)return true;
  a.disabled=true;
  try{
   const res=await request('/api/me/direct-requests/'+encodeURIComponent(id)+'/convert-public',{method:'POST',body:JSON.stringify({})});
   c.toast('已一键发布到公开任务广场');
   if(res.demand?.id)await c.navigate({view:'task',id:res.demand.id});
   else await c.navigate(c.route,{replace:true,force:true});
  }finally{a.disabled=false;}
  return true;
 }

 if(action==='direct-help-consent-open'){
  const title=a.dataset.title||'';
  const problem=a.dataset.problem||'';
  c.showDialog('同意公开脱敏案例',`
   <form id="direct-help-consent-form" class="portal-form" data-id="${h(id)}">
    <p class="direct-help-hint">仅展示下方脱敏摘要，不会公开私密对话或原始附件。需需求方与作者双方均同意后才会展示到主页。</p>
    <label>公开案例标题（≤100字）<input name="title" required maxlength="100" value="${h(title.slice(0,100))}"></label>
    <label>解决的问题（≤1500字）<textarea name="problem" required rows="3" maxlength="1500">${h(problem.slice(0,1500))}</textarea></label>
    <label>解决思路与方案（≤1500字）<textarea name="approach" required rows="3" maxlength="1500" placeholder="简述采用的技术路线或实施方法">通过平台 1v1 定向沟通协作完成方案设计与交付</textarea></label>
    <label>最终成果（≤1500字）<textarea name="outcome" required rows="2" maxlength="1500" placeholder="简述交付成果与实际效果">已完成交付并经双方确认</textarea></label>
    <div class="direct-help-actions">
     <button type="submit" class="primary-button">确认同意公开</button>
    </div>
   </form>
  `);
  return true;
 }

 return false;
}

export async function handleDirectRequestSubmit(form,c){
 if(form.id==='direct-help-form'){
  const f=new FormData(form);
  const submit=form.querySelector('[type=submit]');
  const status=form.querySelector('[data-direct-help-status]');
  submit.disabled=true;
  try{
   const body={
    targetUserId:String(f.get('targetUserId')||''),
    workCode:String(f.get('workCode')||'')||undefined,
    title:String(f.get('title')||''),
    description:String(f.get('description')||''),
    budget:Number(f.get('budget')),
    deadline:String(f.get('deadline')||'')
   };
   await request('/api/me/direct-requests',{method:'POST',body:JSON.stringify(body)});
   c.toast('私密求助已发送给作者');
   await c.navigate({view:'my-helps',box:'sent'});
  }catch(error){
   if(status)status.textContent=error.message;
   if(error.status===401)c.creatorEditAuthenticate?.();
   else c.toast(error.message,'error');
  }finally{submit.disabled=false;}
  return true;
 }

 if(form.id==='direct-help-consent-form'){
  const id=form.dataset.id;
  const f=new FormData(form);
  const submit=form.querySelector('[type=submit]');
  submit.disabled=true;
  try{
   const res=await request('/api/me/direct-requests/'+encodeURIComponent(id)+'/publish-case-consent',{
    method:'POST',
    body:JSON.stringify({
     agree:true,
     publicSummary:{
      title:String(f.get('title')||''),
      problem:String(f.get('problem')||''),
      approach:String(f.get('approach')||''),
      outcome:String(f.get('outcome')||'')
     }
    })
   });
   document.querySelector('#rd-dialog')?.close();
   c.toast(res.publishedCase?'双方均已同意，案例已公开到作者主页':'已记录你的同意，等待对方确认');
   await c.navigate(c.route,{replace:true,force:true});
  }catch(error){
   c.toast(error.message,'error');
  }finally{submit.disabled=false;}
  return true;
 }

 return false;
}

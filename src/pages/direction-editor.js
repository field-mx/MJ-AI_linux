import {h,link,external,date,pageHeading} from '../modules/shared-ui.js';
import {request} from '../modules/api-client.js';
const labels={foundingIdea:'创办理念',principles:'理念与特点',statedGoal:'公开目标与研究方向'},states={pending:'待核对',accepted:'已采用',ignored:'已忽略',superseded:'已被新版本取代'},reasons={identity_mismatch:'机构身份依据不匹配',unverified_locator:'提取位置尚未验证',quote_missing:'原有短引文无法核对',statement_missing:'未找到预期表述',ambiguous_statement:'存在多个可能表述',unrecognized_statement:'无法确认表述含义',publication_date_conflict:'原始发表日期不同',editorial_conflict:'与已编辑原文重叠',invalid_date:'来源日期无效'};
export async function renderDirectionEditor(route,c){
 const d=await c.get('/api/admin/company-directions',{state:route.status==='all'?'all':'pending'});
 return `${pageHeading('公司方向异常核对','正常可验证变化自动同步。这里只处理证据不确定或与编辑重叠的来源，处理前核对原文。')}<nav class="portal-tabs">${link('待核对',{view:'editorial',tab:'company-directions'})}${link('含已处理记录',{view:'editorial',tab:'company-directions',status:'all'})}${link('返回公司方向',{view:'learn',section:'future'})}</nav><p>${h(d.items.length)} 条当前记录。采用只更新来源表述，保留原始发表日期和原有中文整理；不会把目标变成已实现能力。</p><div class="rd-stack">${d.items.map(x=>`<article class="rd-card"><h2>${h(x.companyName)} · ${h(labels[x.fieldKey]||x.fieldKey)}</h2><p>${h(states[x.status])} · ${h(reasons[x.reason]||'来源需要核对')} · ${date(x.detectedAt)}</p><div class="direction-diff"><section><h3>当前可靠表述</h3><p>${h(x.currentText||'暂无')}</p></section><section><h3>${x.status==='pending'?'本次来源候选（尚未公开）':'本次核对的来源表述'}</h3><p>${h(x.proposalText||'没有可可靠提取的候选文本，不能采用。')}</p></section></div><p>${external(x.sourceUrl,'核对官方原文')}</p>${x.status==='pending'?`<form class="portal-form direction-review-form" data-id="${h(x.id)}" data-fingerprint="${h(x.fingerprint)}" data-revision="${h(d.revision)}"><label>处理说明（可选）<textarea name="note" maxlength="500"></textarea></label>${x.canApprove?'<label class="direction-confirm"><input name="confirmMeaning" type="checkbox">我已核对官方原文的机构、含义与范围，确认采用该候选</label>':'<p>缺少可靠候选或机构依据，只能忽略；不可强行发布。</p>'}<div class="portal-actions">${x.canApprove?'<button type="submit" name="decision" value="accept" class="primary-button">采用来源候选</button>':''}<button type="submit" name="decision" value="ignore" class="secondary-button">忽略本次候选</button></div><p role="status" data-review-result></p></form>`:`<p>处理时间 ${date(x.reviewedAt)}${x.reviewNote?' · '+h(x.reviewNote):''}</p>`}</article>`).join('')||'<p>当前没有待核对记录。</p>'}</div>`;
}
export async function handleDirectionReview(form,c,submitter){
 if(!form.matches('.direction-review-form'))return false;
 const values=new FormData(form),action=submitter?.value;if(!['accept','ignore'].includes(action))return true;
 const result=form.querySelector('[data-review-result]');
 if(action==='accept'&&!values.has('confirmMeaning')){result.textContent='请先核对官方原文并勾选确认。';return true;}
 const buttons=[...form.querySelectorAll('button')];buttons.forEach(b=>b.disabled=true);
 try{await request('/api/admin/company-directions',{method:'POST',body:JSON.stringify({id:form.dataset.id,fingerprint:form.dataset.fingerprint,expectedRevision:Number(form.dataset.revision),action,confirmMeaning:values.has('confirmMeaning'),note:values.get('note')})});c.toast(action==='accept'?'已采用核对过的来源表述':'已忽略本次候选');await c.navigate(c.route,{replace:true,force:true});}
 catch(error){result.textContent=error.message;}
 finally{buttons.forEach(b=>b.disabled=false);}return true;
}

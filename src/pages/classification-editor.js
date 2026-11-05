import {h,link,pageHeading,empty} from '../modules/shared-ui.js';
import {request} from '../modules/api-client.js';
export async function renderClassifications(route,c){
 const d=await c.get('/api/admin/content-classifications',{id:route.id});
 return `${pageHeading('内容分类维护','仅维护应用方向、内容形式和主题；正文审核在内容工作台完成。')}<form id="classification-search" class="news-search"><label>文章 ID<input name="id" value="${h(route.id||'')}" placeholder="留空查看全部"></label><button class="secondary-button">查找</button></form>${d.items.length?d.items.map(n=>`<form class="classification-form rd-detail" data-id="${h(n.contentId)}" data-revision="${n.revision}"><h2>${h(n.title)}</h2><p>${link('查看文章',{view:'article',id:n.id})} · ${h(n.contentId)} · 版本 ${n.revision}</p><fieldset><legend>应用方向（可多选，不选表示人工待分类）</legend>${d.directions.map(x=>`<label class="rd-check"><input type="checkbox" name="direction" value="${x.id}" ${n.value.applicationDirections.includes(x.id)?'checked':''}>${h(x.name)}</label>`).join('')}</fieldset><label>内容形式<select name="contentType">${d.contentTypes.map(t=>`<option value="${t.id}" ${t.id===n.value.contentType?'selected':''}>${h(t.name)}</option>`).join('')}</select></label><label>资讯主题<select name="topic"><option value="">待分类</option>${d.topics.map(t=>`<option value="${t.id}" ${t.id===n.value.topic?'selected':''}>${h(t.name)}</option>`).join('')}</select></label><label>纠错理由<input name="reason" minlength="2" maxlength="500" required></label><label><input type="checkbox" name="clear">清除人工覆盖，恢复自动分类</label><p>当前来源：${h(n.value.source)}</p><button class="primary-button">保存分类</button></form>`).join(''):empty('没有找到对应内容。','')}`;
}
export async function handleClassificationSubmit(form,c){
 if(form.id==='classification-search'){await c.navigate({view:'classifications',id:new FormData(form).get('id')});return true;}
 if(!form.matches('.classification-form'))return false;
 const f=new FormData(form);await request('/api/admin/content-classifications',{method:'PUT',body:JSON.stringify({contentId:form.dataset.id,expectedRevision:Number(form.dataset.revision),reason:f.get('reason'),clear:f.has('clear'),value:{applicationDirections:f.getAll('direction'),contentType:f.get('contentType'),topic:f.get('topic')||null}})});
 c.toast('分类已保存');await c.navigate(c.route,{replace:true,force:true});return true;
}

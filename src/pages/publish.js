import {h,button,link,pageHeading,categoryLabels} from '../modules/shared-ui.js';
import {readDraftReferences,renderDraftReferences} from '../modules/task-source-references.js';
export async function renderPublish(route,c){
 const d=c.draft,[industries,refs]=await Promise.all([c.get('/api/public/industries'),readDraftReferences(d,c)]);
 return `${pageHeading('发布任务','写清楚要解决的问题、期望交付和预算。')}<form id="publish-form" class="rd-detail rd-publish-form">
 ${c.draftNotice?`<p class="rd-note" role="status">${h(c.draftNotice)}</p>`:''}${renderDraftReferences(refs)}
 ${d.journeyContext?`<section class="rd-context-box"><h2>我的目标与交付要求</h2><p>这里是本人草稿的整理备注，不随公开任务展示。请把需要对方了解的目标和交付写入下方任务标题与具体要求。</p><label>想解决什么问题<textarea name="journeyGoal" maxlength="500">${h(d.journeyContext.goal)}</textarea></label><label>期望交付（一行一项）<textarea name="journeyDeliverables">${h((d.journeyContext.deliverables||[]).join('\n'))}</textarea></label><label>使用与预算约束<input name="journeyBudgetNote" maxlength="200" value="${h(d.journeyContext.constraints?.budgetNote)}"></label></section>`:''}
 <label>所属行业（任务大分类）<select name="industryId"><option value="">暂不确定，显示在全部任务</option>${industries.items.map(i=>`<option value="${h(i.id)}" ${d.industryId===i.id?'selected':''}>${h(i.name)}</option>`).join('')}</select></label>
 <label>任务类型<select name="category" required>${Object.entries(categoryLabels).filter(([k])=>k!=='unknown').map(([v,label])=>`<option value="${v}" ${d.category===v?'selected':''}>${label}</option>`).join('')}</select></label>
 <label>任务标题<input name="title" required maxlength="80" value="${h(d.title)}" placeholder="用一句话说明你需要什么"/></label>
 <label>具体要求<textarea name="description" required maxlength="2000" rows="7" placeholder="现状、已有资料、期望交付、验收方式">${h(d.description)}</textarea></label>
 <div class="form-grid"><label>预算（人民币元）<input name="budget" type="number" required min="1" max="1000000" step="0.01" value="${h(d.budget)}" /></label><label>期望交付<select name="deadline">${['今天','3 天内','一周内','一个月内'].map(x=>`<option ${x===d.deadline?'selected':''}>${x}</option>`).join('')}</select></label></div>
 <label>技能标签<input name="tags" value="${h((d.tags||[]).join('，'))}" placeholder="最多8项，用逗号分隔" /></label><p id="publish-errors" role="alert"></p>
 <div class="rd-action-row"><button class="primary-button" id="publish-submit" type="submit">发布任务</button>${button('保存草稿','save-draft')}${button('取消','cancel-publish')}</div>
 <p class="rd-note" id="draft-save-status">${c.draftSaveFailed?'浏览器未能保存草稿，当前仅在本次页面中保留，请复制备份。':'草稿按账号保存在当前设备，有效期7天；不会自动发布。'}</p><p class="rd-note">点击发布后，任务标题、具体要求、预算、标签及公开资讯、模型、行业、应用或社区讨论引用将供访客阅读；意向服务者选择仅用于本人后续邀请。</p>
 <p class="rd-note">发布后可在${link('个人中心 · 我发布的任务',{view:'profile',section:'published'})}管理招募，在${link('消息中心',{view:'rooms'})}继续沟通。联系不代表已成交或已付款。</p></form>`;
}

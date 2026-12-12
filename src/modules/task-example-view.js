import {taskPoster} from './task-poster.js';
import {creatorIdentity} from './creator-link.js';
import {h,link,button,money,pageHeading,categoryLabels} from './shared-ui.js';
export function taskExampleCard(t){
 return `<article class="rd-card demo-task-card" data-card-reader="${h(t.id)}" data-demo-task-id="${h(t.id)}">
  ${taskPoster(t,{demo:true})}
  <h3>${link(t.title,{view:'task',id:t.id},'task-card-title')}</h3>
  <div class="task-card-footer">${creatorIdentity({name:'觅解示例'})}</div>
 </article>`;
}
export function taskExampleDetail(t){return `${pageHeading(t.title,'演示任务 · '+t.industryName+' · '+categoryLabels[t.category])}<article class="rd-detail task-example-detail"><p class="demo-task-notice">平台编写的演示需求，用于了解 AI 能做什么以及如何描述任务。参考预算和交付时间仅作示例。</p><div class="rd-section-title"><span class="demo-task-badge">演示任务</span><strong>参考预算 ${money(t.budget)}</strong></div><h2>需求说明</h2><p class="rd-prose">${h(t.description)}</p><h2>交付参考</h2><p>预计时间：${h(t.deadline)}。具体范围、报价与验收标准由真实合作双方确认。</p><div class="rd-chip-row">${t.tags.map(x=>`<span class="tag">${h(x)}</span>`).join('')}</div><div class="rd-action-row">${button('用此模板发布我的需求','use-task-example','','primary-button')}${link('返回这个分类',{view:'market',industry:t.industryId,category:t.category},'secondary-button')}</div></article>`;}

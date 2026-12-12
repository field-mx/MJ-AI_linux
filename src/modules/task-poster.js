import {h,money,categoryLabels} from './shared-ui.js';

// The shapes are static, not derived from user input. Each represents a different deliverable.
const artwork={
 coding:'<rect x="12" y="19" width="94" height="76" rx="9"/><path d="M12 38h94M30 54l12 10-12 10m20 0h23"/><circle cx="24" cy="29" r="2"/><circle cx="33" cy="29" r="2"/>',
 data:'<path d="M9 99h102M18 93V67h12v26m12 0V50h12v43m12 0V61h12v32m12 0V32h12v61M14 51l32-24 25 13 34-30m-16 0h16v16"/>',
 content:'<path d="M30 12h47l19 19v72H30zM77 12v20h19M19 24v88h61M43 48h39M43 59h39M43 70h27M43 81h32"/>',
 design:'<path d="M15 31V14h17m56 0h17v17m0 58v17H88m-56 0H15V89M12 48l48-22 48 22-48 22zM13 63l47 22 47-22M13 77l47 22 47-22"/>',
 workflow:'<rect x="8" y="10" width="41" height="24" rx="6"/><rect x="72" y="48" width="40" height="24" rx="6"/><rect x="8" y="86" width="41" height="24" rx="6"/><path d="M49 22h43v17m-7-7 7 7 7-7M72 60H28v17m-7-7 7 7 7-7"/>',
 other:'<path d="M12 26h96M12 60h96M12 94h96M26 12v96M60 12v96M94 12v96"/><circle cx="60" cy="60" r="46"/><path d="m60 14 46 46-46 46-46-46z"/>'
};
const themes=[
 ['design',/design|image|video|图像|图片|视频|画面|多模态|设计|海报|美术/i],
 ['coding',/coding|agent|software|智能体|开发|代码|编程|脚本|Python|RAG|知识库|问答助手|程序|前端/i],
 ['data',/data|analysis|数据|分析|看板|预测|可视化/i],
 ['content',/content|writing|marketing|写作|内容|文案|选题|撰写|文章|标题|文献/i],
 ['workflow',/workflow|office|流程|办公|自动化|表格|自动|会议|排期|课件/i]
];
const selectTheme=value=>themes.find(([,pattern])=>pattern.test(value))?.[0];
function variant(id){
 let hash=0;
 for(const char of String(id))hash=(Math.imul(hash,31)+char.codePointAt(0))>>>0;
 return hash%3;
}
export function taskPoster(task,{demo=false}={}){
 const tags=(Array.isArray(task.tags)?task.tags:task.skills||[]);
 const skills=Array.isArray(tags)?tags.filter(v=>typeof v==='string'&&v.trim()).slice(0,2):[];
 const theme=selectTheme(task.category)||selectTheme(task.industry)||selectTheme([task.title,...skills].join(' '))||selectTheme(task.industryId)||'other';
 const category=Object.hasOwn(categoryLabels,task.category)?categoryLabels[task.category]:task.category||task.industryName||'任务';
 const budget=Number(task.budget);
 const summary=String(task.description||'').trim().split(/[。！？\n]/,1)[0]||task.title;
 const open=task.status==='matching';
 return `<div class="task-poster-frame" data-poster-theme="${h(theme)}" data-poster-variant="${h(variant(task.id))}" data-card-reader-cover>
  <svg viewBox="0 0 120 120" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${artwork[theme]}</svg>
  <div class="task-poster-head"><span>${h(demo?'演示示例':category)}</span><strong class="task-poster-budget">${h(Number.isFinite(budget)&&budget>0?money(budget):'面议')}</strong></div>
  <p class="task-poster-summary">${h(summary)}</p>
  <div class="task-poster-meta"><span class="task-poster-skills">${skills.map(tag=>`<span>${h(tag)}</span>`).join('')}</span>
   <span class="task-poster-deadline">${h(task.deadline)}</span>${demo?'':`<span class="task-poster-state${open?' is-open':''}">${open?'招募中':'已关闭'}</span>`}
  </div>
 </div>`;
}

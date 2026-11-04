import {h,link,date,external} from './shared-ui.js';
import {landscape,vertical} from './leaderboard-overview.js';
import {makerColor} from './ranking-identity.js';
const purposes=[
 ...[['finance','财务与会计'],['strategy','战略与运营'],['legal','法律事务'],['medical','医疗健康'],['engineering','工程技术'],['economics','经济分析']].map(([id,name])=>({id,name,lead:id,description:'比较 '+name+' 任务的专项能力，以原站独立指标为准。',cards:[[id,name+'指数'],['reasoning','逻辑推理'],['agentic','知识工作']]})),
 {id:'coding',name:'编程开发',lead:'coding',description:'写代码、做网站、让智能体完成开发任务。',cards:[['coding','编程能力'],['reasoning','逻辑推理'],['agentic','智能体执行']]},
 {id:'research',name:'科研分析',lead:'research',description:'查资料、做研究、分析数据，比较具体任务成绩。',cards:[['research','研究任务'],['data_analysis','数据分析'],['reasoning','逻辑推理']]},
 {id:'office',name:'办公自动化',lead:'agentic',description:'处理工作流程、操作浏览器，完成多步骤任务。',cards:[['agentic','多步骤执行'],['browser','浏览器操作'],['design','设计任务']]},
 {id:'image',name:'图像创作',lead:'image',description:'图像生成、图片编辑与视觉理解分别比较。',cards:[['image','图像生成'],['image_editing','图片编辑'],['vision','视觉理解']]},
 {id:'video',name:'视频制作',lead:'video',description:'文生视频、图生视频与视频编辑分别比较。',cards:[['video','文生视频'],['image_video','图生视频'],['video_editing','视频编辑']]},
 {id:'speech',name:'语音交互',lead:'speech',description:'语音合成、识别与翻译分别比较。',cards:[['speech','语音合成'],['speech_recognition','语音识别'],['speech_translation','语音翻译']]}
];
const unavailable=label=>`<div class="lb-no-data"><span aria-hidden="true">—</span><p>当前来源尚无${h(label)}专项成绩</p><small>不使用综合智能分数代替专项评测</small></div>`;
export function renderPurposeRankings(route,data){
 const source=data.availableSources.find(s=>s.id===data.selectedSourceId),selected=purposes.find(p=>p.id===(route.purpose||(source?.id==='aa-public-page'?'finance':'coding')))||purposes.find(p=>p.id==='coding'),byDimension=new Map(data.rankings.map(s=>[s.dimension,s]));
 const primary=byDimension.get(selected.lead),scope=route.scope==='domestic'?'国模':'全球所有模型';
 const mode=['cost','release'].includes(route.purposePlot)?route.purposePlot:(primary?.entries||[]).some(e=>Number.isFinite(e.taskCost)&&e.taskCost>=0)?'cost':'release';
 const stamp=s=>s?.sourceUpdatedAt||s?.publishedAt||s?.fetchedAt;
 const sourceName=source?.name||'暂无评测来源';
 const backup=data.availableSources.find(s=>selected.cards.some(([dim])=>s.dimensions.includes(dim))&&s.id!==source?.id);
 return `<section class="purpose-rankings leaderboard-overview" data-purpose-section data-purpose="${h(selected.id)}" data-purpose-source="${h(source?.id||'')}"><header class="lb-purpose-heading"><div><p class="portal-kicker">按你想做的事，继续选 AI</p><h2>不同用途，分别看排名</h2><p>同一家公司在不同任务上各有所长，先选择你的用途。</p></div><span class="lb-purpose-scope">${h(scope)}</span></header>
 <form id="purpose-ranking-filters" class="lb-toolbar"><label>用途榜单来源<select name="purposeSource" aria-label="用途榜单数据来源">${data.availableSources.map(s=>`<option value="${h(s.id)}" ${s.id===source?.id?'selected':''}>${h(s.name)}${s.dimensions.length?'':' · 暂无专项数据'}</option>`).join('')}</select></label><button type="submit" class="secondary-button">应用来源</button><p class="lb-source-explanation">此处独立选择专项评测来源；沿用上方的范围与搜索词。</p></form>
 <nav class="lb-purpose-tabs" aria-label="选择 AI 用途">${purposes.map(p=>link(p.name+(p.cards.some(([dim])=>byDimension.get(dim)?.entries.length)?'':' · 暂缺数据'),{...route,view:'rankings',purpose:p.id,purposePlot:undefined},p.id===selected.id?'is-active':'')).join('')}</nav>
 <div class="lb-section-title"><div><h3>${h(selected.name)}</h3><p>${h(selected.description)} ${h(source?.accessMode==='manual'?'人工公开快照':'独立专项评测')} · ${h(sourceName)}</p></div>${source?external(source.homepageUrl,'数据原站'):''}</div>
 ${source?.status==='stale'?`<p class="lb-purpose-note">原站同步暂不可用，显示上次成功的数据 · ${date(source.lastSuccessAt)}</p>`:''}${!primary?.entries.length?`<p class="lb-purpose-note">${primary?'当前范围或关键词下没有匹配的专项记录。':'当前来源未提供此用途的专项成绩。'}${backup?link('切换到 '+backup.name,{...route,view:'rankings',purposeSource:backup.id},'text-button'):link('查看模型库',{view:'models'},'text-button')}</p>`:''}
 <section class="lb-panel leaderboard-feature" data-purpose-chart="${h(selected.lead)}"><header><div><h3>${h(selected.name)} · 能力与${mode==='cost'?'成本':'发布时间'}</h3><p>前三家公司各连一条模型线；点击图中模型可查看详情</p></div><nav class="lb-view-tabs" aria-label="用途关系图横轴">${[['cost','成本与能力'],['release','发布时间']].map(([plot,label])=>link(label,{...route,view:'rankings',purpose:selected.id,purposePlot:plot},plot===mode?'is-active':'')).join('')}</nav></header>${primary?landscape(primary,mode,makerColor):unavailable(selected.name)}<footer>${h(sourceName)} · ${date(stamp(primary))} · ${h(scope)}</footer></section>
 <div class="lb-small-charts">${selected.cards.map(([dimension,label])=>{const snapshot=byDimension.get(dimension);return `<section class="lb-panel" data-purpose-chart="${h(dimension)}"><header><span class="lb-panel-dot" aria-hidden="true"></span><div><h3>${h(label)}</h3><p>${h(snapshot?.metricName||'专项评测未接入')}${snapshot?' · '+h(snapshot.scoreUnit||'分'):''}</p></div></header>${snapshot?vertical(snapshot,'score',makerColor):unavailable(label)}<footer>${h(sourceName)} · ${date(stamp(snapshot))}</footer></section>`;}).join('')}</div>
 </section>`;
}

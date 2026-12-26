import {adminPoints,mountAdminPoints} from './points.js';
import {h,link} from '../modules/shared-ui.js';
import {request} from '../modules/api-client.js';
import {workRoute} from '../modules/router.js';
import {renderWorkModelLogos} from '../modules/work-models-ui.js';

const endpoint='/api/admin/console/';
const tabs={overview:'网站使用情况','api-config':'API 与模型配置',deployments:'案例部署管理',points:'积分与奖励'};
export const presets={
 deepseek:['DeepSeek','https://api.deepseek.com','deepseek-chat'],
 gemini:['Google Gemini','https://generativelanguage.googleapis.com/v1beta/openai/','gemini-2.5-flash-lite'],
 qwen:['通义千问','https://dashscope.aliyuncs.com/compatible-mode/v1','qwen-turbo'],
 custom:['自定义','','']
};
const number=n=>Number(n||0).toLocaleString('zh-CN');
const percent=n=>(100*n).toFixed(1)+'%';
const size=bytes=>bytes>=2**30?(bytes/2**30).toFixed(1)+' GB':number(Math.round(bytes/2**20))+' MB';
const status=(mode,runnable)=>!runnable?'无运行包':mode==='pinned'?'手动部署中':mode==='auto_top10'?'积分自动入选':'未部署';
const metric=(label,value,note)=>`<div class="ac-metric"><span>${h(label)}</span><strong>${number(value)}</strong><span>${h(note)}</span></div>`;
const meter=(label,value,max)=>`<progress aria-label="${h(label)}" value="${Math.min(value,max)}" max="${max||1}"></progress>`;

function overview({business:b,health:s,search:{today,last7Days,llm},deployment:d}){
 const hours=Math.floor(s.uptimeSeconds/3600);
 return `<div class="ac-metrics">
 ${metric('注册用户',b.totalUsers,'正式账号 '+number(b.formalUsers)+' · 近 7 天新增 '+number(b.newUsers7d))}
 ${metric('已发布案例',b.publishedWorks,'待审核 '+number(b.pendingWorks)+' · 草稿 '+number(b.draftWorks))}
 ${metric('累计试用',b.totalTrials,'Star '+number(b.totalStars))}
 ${metric('社区公开帖子',b.publicPosts,'评论 '+number(b.publicComments))}
 ${metric('招募中任务',b.openTasks,'订单 '+number(b.orders))}
 ${metric('今日检索',today.totalQueries,'缓存命中率 '+percent(today.hitRate))}
 </div>
 <div class="ac-pair">
  <section class="ac-panel"><h2>模型今日配额</h2>
   <div class="ac-row"><span>${llm.enabled?h(llm.model):'未启用'}</span><strong>${number(llm.used)} / ${number(llm.dailyLimit)}</strong></div>
   ${meter('今日模型配额',llm.used,llm.dailyLimit)}
   <p>今日缓存命中 ${number(today.cacheHits)} 次</p>
   <p>近 7 天检索 ${number(last7Days.totalQueries)} 次，缓存命中率 ${percent(last7Days.hitRate)}</p>
  </section>
  <section class="ac-panel"><h2>服务器状态</h2>
   <div class="ac-row"><span>内存</span><strong>${size(s.memoryUsed)} / ${size(s.memoryTotal)}</strong></div>
   ${meter('内存使用量',s.memoryUsed,s.memoryTotal)}
   <p>进程内存 ${size(s.rss)} · 磁盘剩余 ${size(s.diskFree)}</p>
   <p>运行 ${Math.floor(hours/24)} 天 ${hours%24} 小时 ${Math.floor(s.uptimeSeconds/60)%60} 分钟</p>
   <p>体验位　手动 ${number(d.pinnedCount)} + 自动 ${number(d.autoCount)} / 10</p>
  </section>
 </div>
 <section class="ac-panel"><h2>热门案例 Top 10</h2>
 <table><thead><tr><th>案例</th><th>作者</th><th>试用</th><th>Star</th><th>部署状态</th></tr></thead>
 <tbody>${b.topWorks.map(w=>`<tr><td>${link(w.title,workRoute(w))}</td><td>${h(w.authorName)}</td><td data-label="试用">${number(w.trialCount)}</td><td data-label="Star">${number(w.starsCount)}</td><td>${status(w.deploymentMode,w.canRunOnPlatform)}</td></tr>`).join('')}</tbody></table>
 ${b.topWorks.length?'':'暂无公开案例'}</section>`;
}

function secret(name,label,mask){
 return `<div><label>${label}<input type="password" name="${name}" placeholder="${h(mask||'尚未配置')}" autocomplete="new-password" maxlength="2048"></label>
 <button class="ac-text" type="button" data-clear="${name}" aria-pressed="false">清除密钥</button></div>`;
}
function apiForm({searchLlm:l,externalSearch:e,usingEnv,envFields=[]}){
 return `<fieldset data-api-config class="ac-panel">
  <div class="ac-row"><h2>查询编译模型</h2><label class="ac-switch"><input type="checkbox" name="enabled" ${l.enabled?'checked':''}>启用模型</label></div>
  <div class="ac-presets">${Object.entries(presets).map(([id,[title,,model]])=>`<button type="button" data-preset="${id}" aria-pressed="${l.preset===id}"><strong>${title}</strong><span>${model||'OpenAI 兼容'}</span></button>`).join('')}</div>
  <div class="ac-pair">
   <label>Base URL<input name="baseUrl" type="url" placeholder="https://" value="${h(l.baseUrl)}"></label>
   <label>Model<input name="model" value="${h(l.model)}" maxlength="150"></label>
   ${secret('apiKey','API Key',l.apiKeyMask)}
   <label>日调用上限<input type="number" min="0" max="50000" required name="dailyLimit" value="${h(l.dailyLimit)}"></label>
  </div>
  <h2>外部搜索</h2>
  <div class="ac-pair">
   ${secret('githubToken','GitHub 只读 Token（可选）',e.githubTokenMask)}
   <label>搜索服务<select name="webSearchProvider">${[['','不启用'],['brave','Brave'],['tavily','Tavily']].map(([id,label])=>`<option value="${id}" ${id===e.webSearchProvider?'selected':''}>${label}</option>`).join('')}</select></label>
   ${secret('webSearchApiKey','搜索 API Key（可选）',e.webSearchApiKeyMask)}
  </div>
  <p>密钥留空保留原值。切换服务地址后需重新输入。${usingEnv?' 当前使用环境变量的字段有 '+h(envFields.join('、'))+'。':''}</p>
  <div class="ac-row"><button type="button" class="secondary-button" data-console-test>测试连通性</button><button type="button" class="primary-button" data-console-save>保存并立即生效</button></div>
 </fieldset>`;
}

function deploymentPanel({items,pinnedWorkIds}){
 return `<fieldset class="ac-panel" data-deployments>
  <div class="ac-row"><strong data-deploy-summary></strong><button type="button" class="secondary-button" data-deploy-reset>恢复纯自动前 10</button></div>
  <div class="ac-tools"><input aria-label="搜索案例" data-deploy-search type="search" placeholder="搜索标题、编号或作者">
   <select aria-label="筛选部署状态" data-deploy-filter><option value="all">全部</option><option value="active">可在线体验</option><option value="inactive">未部署</option></select>
   <button type="button" class="primary-button" data-deploy-save>保存部署方案</button>
  </div>
  <p data-deploy-limit hidden>已选满 10 个，请先取消一个手动部署。</p>
  ${items.map(w=>`<article class="ac-work" data-runnable="${Boolean(w.canRunOnPlatform)}" data-order="${pinnedWorkIds.indexOf(w.id)}">
   ${/^\/api\/public\/(works|community)\/media\/[\w-]+$/.test(w.coverUrl)?`<img class="ac-cover" alt="" src="${h(w.coverUrl)}" loading="lazy">`:`<span class="ac-cover" aria-hidden="true">${h([...w.title][0])}</span>`}
   <div class="ac-name">${link(w.title,workRoute(w))}<span>${h(w.workCode)} · ${h(w.authorName)}</span></div>
   <div class="ac-sub">${renderWorkModelLogos(w.usedModels)} <span>${number(w.points)} 积分 · ★ ${number(w.starsCount)} · 试用 ${number(w.trialCount)}</span></div>
   <span data-mode>${status(w.deploymentMode,w.canRunOnPlatform)}</span>
   <button type="button" class="secondary-button" data-pin="${h(w.id)}" aria-pressed="${w.isPinned}">${w.isPinned?'取消手动':'开启部署'}</button>
  </article>`).join('')}
  <p data-deploy-empty hidden>没有符合条件的案例。</p>
 </fieldset>`;
}

export async function renderAdminConsole(route,c){
 const back=link('返回个人中心',{view:'profile'});
 const denied=`<section class="rd-empty" data-console-denied><h1>无权访问站长控制台</h1>${back}</section>`;
 if(c.user?.canAccessAdminConsole!==true)return denied;
 const tab=Object.hasOwn(tabs,route.tab)?route.tab:'overview';
 let data;
 try{data=await c.get(tab==='points'?'/api/admin/points/overview':endpoint+tab);}
 catch(error){if(error.status===403)return denied;throw error;}
 return `<section class="admin-console" data-admin-console data-current-tab="${tab}">
  <header class="ac-row"><h1>站长控制台</h1><div class="ac-row">${back}<button type="button" class="secondary-button" data-action="retry">刷新数据</button></div></header>
  <nav aria-label="站长控制台">${Object.entries(tabs).map(([id,title])=>`<a data-route data-console-tab="${id}" href="?view=admin-console&amp;tab=${id}" ${id===tab?'aria-current="page"':''}>${title}</a>`).join('')}</nav>
  <div data-console-body>${tab==='points'?adminPoints(data):tab==='overview'?overview(data):tab==='api-config'?apiForm(data):deploymentPanel(data)}</div>
  <div role="status" data-console-status></div>
 </section>`;
}

function bindApi(box,send,report){
 const input=name=>box.querySelector('[name="'+name+'"]');
 const clear=name=>box.querySelector('[data-clear="'+name+'"]');
 const keys=['apiKey','githubToken','webSearchApiKey'];
 const reset=(name,remove=false)=>{
  input(name).value='';
  clear(name).setAttribute('aria-pressed',String(remove));
  clear(name).textContent=remove?'撤销清除':'清除密钥';
  input(name).placeholder=remove?'保存后清除':input(name).dataset.mask;
 };
 for(const name of keys){
  const field=input(name);
  field.dataset.mask=field.placeholder;
  clear(name).addEventListener('click',()=>reset(name,clear(name).getAttribute('aria-pressed')!=='true'));
  field.addEventListener('input',()=>{
   clear(name).setAttribute('aria-pressed','false');
   clear(name).textContent='清除密钥';
  });
 }
 const presetButtons=box.querySelectorAll('[data-preset]');
 const select=id=>presetButtons.forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.preset===id)));
 const changed=name=>{
  reset(name);
  input(name).placeholder='请重新输入密钥';
  report('');
 };
 input('baseUrl').addEventListener('input',()=>{select('custom');changed('apiKey');});
 input('webSearchProvider').addEventListener('change',()=>changed('webSearchApiKey'));
 for(const button of presetButtons)button.addEventListener('click',()=>{
  const id=button.dataset.preset;
  const [,url,model]=presets[id];
  if(input('baseUrl').value!==url)changed('apiKey');
  select(id);
  input('baseUrl').value=url;
  input('model').value=model;
 });
 const run=test=>{
  for(const field of box.querySelectorAll('input'))if(!field.reportValidity())return;
  const searchLlm={
   enabled:input('enabled').checked,preset:box.querySelector('[data-preset][aria-pressed=true]')?.dataset.preset||'custom',
   baseUrl:input('baseUrl').value.trim(),model:input('model').value.trim(),dailyLimit:Number(input('dailyLimit').value)
  };
  if(searchLlm.enabled&&(!searchLlm.baseUrl.startsWith('https://')||!searchLlm.model)){
   report('请填写 HTTPS 服务地址和模型名称。',false);return;
  }
  const externalSearch={webSearchProvider:input('webSearchProvider').value};
  for(const name of keys){
   const target=name==='apiKey'?searchLlm:externalSearch;
   target[name]=input(name).value;
   target['clear'+name[0].toUpperCase()+name.slice(1)]=clear(name).getAttribute('aria-pressed')==='true';
  }
  if(test&&!searchLlm.enabled){report('请先启用模型再测试。',false);return;}
  if(test&&!searchLlm.dailyLimit){report('日调用上限为 0，无法发起测试。',false);return;}
  send(test?'api-config/test':'api-config',test?{searchLlm}:{searchLlm,externalSearch});
 };
 box.querySelector('[data-console-test]').addEventListener('click',()=>run(true));
 box.querySelector('[data-console-save]').addEventListener('click',()=>run(false));
}

function bindDeploy(box,send,report){
 const rows=[...box.querySelectorAll('.ac-work')].map(el=>({
  el,button:el.querySelector('[data-pin]'),order:Number(el.dataset.order),
  runnable:el.dataset.runnable==='true',keywords:el.querySelector('.ac-name').textContent.toLowerCase()
 }));
 const selected=new Set(rows.filter(x=>x.order>=0).sort((a,b)=>a.order-b.order).map(x=>x.button.dataset.pin));
 const search=box.querySelector('[data-deploy-search]'),filter=box.querySelector('[data-deploy-filter]');
 function refresh(){
  const term=search.value.trim().toLowerCase();
  let auto=0,active=0,visible=0;
  for(const {el,button,runnable,keywords} of rows){
   const pinned=selected.has(button.dataset.pin);
   const mode=pinned?'pinned':selected.size+auto<10?'auto_top10':'none';
   if(mode==='auto_top10')auto++;
   const online=mode!=='none'&&runnable;
   if(online)active++;
   el.hidden=!keywords.includes(term)||(filter.value!=='all'&&(filter.value==='active')!==online);
   if(!el.hidden)visible++;
   button.disabled=!pinned&&selected.size>=10;
   button.setAttribute('aria-pressed',String(pinned));
   button.textContent=pinned?'取消手动':'开启部署';
   el.querySelector('[data-mode]').textContent=status(mode,runnable);
  }
  box.querySelector('[data-deploy-empty]').hidden=visible!==0;
  box.querySelector('[data-deploy-limit]').hidden=selected.size<10;
  box.querySelector('[data-deploy-summary]').textContent='已选手动部署 '+selected.size+' / 10 · 按积分自动补位 '+auto+' 个 · 合计可体验 '+active+' / 10';
 }
 const dirty=()=>{refresh();report('方案已调整，保存后生效。');};
 for(const {button} of rows)button.addEventListener('click',()=>{
  const id=button.dataset.pin;
  if(!selected.delete(id)&&selected.size<10)selected.add(id);
  dirty();
 });
 search.addEventListener('input',refresh);
 filter.addEventListener('change',refresh);
 box.querySelector('[data-deploy-reset]').addEventListener('click',()=>{selected.clear();dirty();});
 box.querySelector('[data-deploy-save]').addEventListener('click',()=>send('deployments',{pinnedWorkIds:[...selected]}));
 refresh();
}

export function mountAdminConsole(content,signal){
 const root=content.querySelector('[data-admin-console]');
 if(!root)return;
 const message=root.querySelector('[data-console-status]');
 function report(text,ok){
  message.textContent=text;
  message.dataset.state=ok===undefined?'info':ok?'success':'error';
  if(text&&ok!==undefined)requestAnimationFrame(()=>{
   if(signal.aborted||!message.isConnected)return;
   const nav=document.querySelector('#global-nav');
   const bottom=nav&&getComputedStyle(nav).position==='fixed'?nav.getBoundingClientRect().top:window.innerHeight;
   if(message.getBoundingClientRect().bottom>bottom-12)message.scrollIntoView({block:'end',behavior:'instant'});
  });
 }
 const body=root.querySelector('[data-console-body]');
 if(root.dataset?.currentTab==='points')return mountAdminPoints(body,signal,report);
 function bind(){
  const box=body.querySelector('fieldset');
  if(!box)return;
  const send=async(path,payload)=>{
   if(box.disabled)return;
   box.disabled=true;
   const test=path==='api-config/test';
   report(test?'正在测试…':'正在保存…');
   try{
    const data=await request(endpoint+path,{method:test?'POST':'PUT',body:JSON.stringify(payload),signal});
    if(signal.aborted)return;
    if(test){
     const sample=data.samplePlan;
     report(data.ok?'连接成功 · '+data.latencyMs+' ms · '+[...sample.zhKeywords,...sample.enKeywords].join(' / '):data.error||'测试失败',data.ok);
    }else{
     body.innerHTML=path==='deployments'?deploymentPanel(data):apiForm(data);
     bind();
     report(path==='deployments'?'部署方案已生效。':'配置已保存并生效。',true);
    }
   }catch(error){
    if(!signal.aborted)report(error.status===403?'无权执行此操作。':error.status===400?'请检查配置格式和已选择的案例。':'操作失败，请稍后重试。',false);
   }finally{box.disabled=false;}
  };
  if(box.hasAttribute('data-api-config'))bindApi(box,send,report);
  else bindDeploy(box,send,report);
 }
 bind();
 signal.addEventListener('abort',()=>{
  for(const input of body.querySelectorAll('input[type=password]'))input.value='';
 },{once:true});
}

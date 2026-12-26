import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {renderWorkDetail,renderWorkDetailBody} from '../../src/pages/work-detail.js';
import {renderWorksHubCards} from '../../src/pages/works-hub.js';
import {parseRoute,routeUrl,workRoute} from '../../src/modules/router.js';

import {renderWorkEditor} from '../../src/pages/work-editor.js';
import {renderWorkModelsPicker,renderWorkModelLogos} from '../../src/modules/work-models-ui.js';
import {renderCreatorProfileBody} from '../../src/pages/creator-profile.js';
import {easyWriteTool} from '../../src/modules/builtin-tools.js';

const id='work_42424242-4242-4242-8242-424242424242';
const author={id:'author',name:'作者',viewerState:{following:false}};
const work={
 id,workCode:'MJ:2612.00042',authorId:author.id,title:'创作工具',type:'app',
 summary:'从示例开始',description:'第一步，上传文件',canTryOnPlatform:true,hostedEligible:true,starRank:10,
 packageFile:{id:'pkg'},runtimeStatus:'static_sandbox',sandboxUrl:'/sandbox/works/'+id+'/index.html',
 usedModels:[{company:'OpenAI',model:'GPT-5'},{company:'OpenAI',model:'o3'},{company:'Local',model:'<svg> & "本地"'}]
};

test('introduction presents every model without executing the sandbox, and trial keeps the same six theme hooks and discussion',()=>{
 const intro=renderWorkDetailBody({work,author});
 const trial=renderWorkDetailBody({work,author},{mode:'try'});
 for(const html of [intro,trial]){
  assert.deepEqual(Array.from(html.matchAll(/data-theme-block="([^"]+)"/g),m=>m[1]).sort(),
   ['app_stage','author_ip','demo_gallery','hero_header','intro_body','source_actions']);
  assert.equal(html.match(/data-work-comments/g).length,1);
  assert.ok(html.includes('data-work-id="'+id+'"'));
  assert.doesNotMatch(html,/<script\b|<[^>]+\son\w+=|allow-same-origin/i);
 }
 assert.match(intro,/data-work-mode="intro"/);
 assert.match(intro,/data-work-model-list[\s\S]*GPT-5[\s\S]*o3[\s\S]*&lt;svg&gt; &amp; &quot;本地&quot;/);
 assert.match(intro,/data-work-try data-route href="\?view=work&amp;id=MJ%3A2612\.00042&amp;mode=try">进入在线体验 →/);
 assert.match(intro,/data-theme-block="intro_body" open>[\s\S]*第一步，上传文件[\s\S]*data-work-comments/);
 assert.doesNotMatch(intro,/work-sandbox-iframe|\/sandbox\/works\/|\/embed\/tryout/);
 assert.match(trial,/data-work-mode="try"[\s\S]*data-work-back-intro data-route href="\?view=work&amp;id=MJ%3A2612\.00042" aria-label="返回案例介绍"[^>]*><svg[^]*?<\/svg><\/a>/);
 assert.match(trial,/class="work-sandbox-iframe"[^>]*sandbox="allow-scripts allow-forms" referrerpolicy="no-referrer"/);
 assert.equal(trial.split('data-work-trial')[1].match(/class="work-model-logo"/g).length,2);
 assert.deepEqual(parseRoute(routeUrl(workRoute(work,'try'))),{view:'work',id:work.workCode,mode:'try'});
 assert.deepEqual(parseRoute('?view=work&id=x&mode=other'),{view:'work',id:'x'});
});

test('direct try requests fall back to introduction, with preview limited to the owner or an administrator',async()=>{
 const item={...work,canTryOnPlatform:false,hostedEligible:false,starRank:11,sandboxUrl:'',demoUrl:'https://example.test/help',allowDemoEmbed:true};
 const render=user=>renderWorkDetail({id,mode:'try'},{user,get:async()=>({work:item,author})});
 for(const user of [null,{id:'visitor'},{id:'demo',isAdmin:true,isDemo:true}]){
  const html=await render(user);
  assert.match(html,/data-work-mode="intro"/);
  assert.match(html,/当前 Star 排名第 11 名 · 暂未获得在线体验名额/);
  assert.match(html,/打星支持/);
  assert.match(html,/href="https:\/\/example\.test\/help"/);
  assert.match(html,/下载源码压缩包/);
  assert.doesNotMatch(html,/work-sandbox-iframe|data-work-try|\/embed\/tryout/);
 }
 for(const user of [author,{id:'admin',isAdmin:true}]){
  const html=await render(user);
  assert.match(html,/data-work-mode="try"/);
  assert.ok(html.includes('src="'+work.sandboxUrl+'"'));
 }
 const displaced=renderWorkDetailBody({work:{...item,starRank:8},author},{mode:'try'});
 assert.match(displaced,/当前 Star 排名第 8 名 · 暂未获得在线体验名额/);
 const pinned=renderWorkDetailBody({work:{...work,starRank:13,deploymentMode:'pinned'},author},{mode:'try'});
 assert.match(pinned,/data-work-mode="try"/);
 const unavailable=renderWorkDetailBody({work:{...work,runtimeStatus:'none',sandboxUrl:'',canTryOnPlatform:false},author},{mode:'try'});
 assert.doesNotMatch(unavailable,/work-sandbox-iframe|data-work-try|data-work-support/);
});

test('EasyWrite keeps its introduction and canvas in a single isolated document with one discussion',async()=>{
 const intro=await renderWorkDetail({id:'easywrite'},{get:async()=>({author})});
 assert.match(intro,/data-work-id="easywrite"[\s\S]*data-work-model-list[\s\S]*href="\/tools\/easywrite\/\?from=intro"[\s\S]*data-work-comments/);
 assert.doesNotMatch(intro,/work-toggle-star|防抄袭存证|<iframe/);
 const html=readFileSync(new URL('../../src/tools/easywrite/index.html',import.meta.url),'utf8');
 const code=readFileSync(new URL('../../src/tools/easywrite/easywrite.js',import.meta.url),'utf8');
 assert.match(html,/data-work-id="easywrite"[\s\S]*data-work-card>[\s\S]*data-work-intro[\s\S]*data-work-trial[\s\S]*id="drawing"[\s\S]*data-work-comments/);
 assert.match(code,/introUrl: '\/tools\/easywrite\/\?mode=intro'/);
 assert.equal(html.match(/data-work-comments/g).length,1);
 assert.match(code,/mountWorkComments\(document.querySelector\('\[data-work-comments\]'\), 'easywrite'\)/);
});

test('industry materials open an introduction with their own attribution and no invented usage or model badges',async()=>{
 const item={id:'app-research',kind:'source_case',industryId:'research',title:'案例资料',task:'分析数据',source:{url:'https://example.test/source',title:'真实来源'}};
 const card=renderWorksHubCards([{item,isCreatorWork:false}]);
 assert.match(card,/href="\?view=work&amp;id=app-research"/);
 assert.doesNotMatch(card,/work-model-logo/);
 const html=await renderWorkDetail({id:item.id,mode:'try'},{get:async path=>{
  assert.equal(path,'/api/public/applications/app-research');
  return {item};
 }});
 assert.match(html,/data-work-mode="intro"/);
 assert.match(html,/href="https:\/\/example\.test\/source"/);
 assert.match(html,/href="\?view=industry&amp;id=research&amp;applicationId=app-research"/);
 assert.doesNotMatch(html,/GPT-6\.2|data-work-try|work-sandbox-iframe|work-model-logo|work-toggle-star/);
});

test('industry introductions keep the gallery back arrow and full touch area within the mobile gutter',async()=>{
 const item={id:'app-mobile',kind:'editorial_guide',title:'案例使用指南'};
 const html=await renderWorkDetail({id:item.id},{get:async()=>({item})});
 const back=renderWorkDetailBody({work,author}).match(/<a class="back-link work-back-link"[^>]*href="\/\?view=works"[^>]*><svg[\s\S]*?<\/svg><\/a>/)?.[0];
 assert.ok(back&&html.includes(back));
 const css=readFileSync(new URL('../../src/styles/work-base.css',import.meta.url),'utf8');
 assert.match(css,/\[data-application-intro\] \.work-title-row \.work-back-link\s*\{[^}]*flex:0 0 44px;[^}]*height:44px;[^}]*border-radius:50%/);
 assert.match(css,/@media \(max-width:767px\)\{\s*\[data-application-intro\] \.work-detail-head\{padding-inline:var\(--portal-gutter,12px\)/);
});

const models=[{company:'OpenAI',model:'GPT-5'},{company:'OpenAI',model:'o3'},{company:'Google',model:'Gemini 2.5 Pro'}];

test('empty editor starts unselected, persisted models prefill without interpolating untrusted HTML',async()=>{
 const html=await renderWorkEditor({},{});
 assert.ok(html.indexOf('name="summary"')<html.indexOf('data-work-models-picker'));
 assert.ok(html.indexOf('data-work-models-picker')<html.indexOf('name="description"'));
 assert.match(html,/所用 AI 模型（必填，可多选）/);
 assert.match(html,/请至少选择一个模型/);
 assert.doesNotMatch(html,/data-work-model-remove/);
 assert.equal(html.match(/data-work-model-tab=/g).length,11);
 assert.match(html,/data-work-model-company>[^]*value="Local" selected>本地算法 \/ 其他/);
 assert.match(renderWorkModelsPicker({}),/移除 OpenAI · GPT-6\.2 Astra/);
 const list=renderWorkModelsPicker({usedModels:[...models,{company:'"><svg>',model:'<script>危险</script>'}]});
 assert.equal(list.match(/data-work-model-remove=/g).length,4);
 assert.equal(list.match(/aria-pressed="true"/g).length,2);
 assert.match(list,/&lt;script&gt;危险&lt;\/script&gt;/);
 assert.doesNotMatch(list,/<script|<svg\b|<[^>]+ on\w+=/i);
});

test('hub and creator cards share company grouping, local icons and four-logo overflow',()=>{
 const item={id:'item',title:'案例',usedModels:models};
 const creator={id:'author',name:'作者'};
 for(const html of [
  renderWorksHubCards([{item,isCreatorWork:true}]),
  renderCreatorProfileBody({creator,works:[item]})
 ]){
  assert.match(html,/works-card-model-logos/);
  assert.equal(html.match(/class="work-model-logo"/g).length,2);
  assert.equal(html.match(/openai\.svg/g).length,1);
  assert.equal(html.match(/google\.svg/g).length,1);
 }
 const badges=renderWorkModelLogos([...models,...['Alibaba','Kimi','Local','MiniMax'].map(company=>({company,model:'模型'}))]);
 assert.equal(badges.match(/class="work-model-logo"/g).length,4);
 assert.match(badges,/>[+]2<\/span>/);
 assert.match(renderWorkModelLogos([]),/openai\.svg/);
});

test('EasyWrite cards enter a public introduction, which links to the dedicated tool',async()=>{
 const work={...easyWriteTool,builtinTool:true};
 const html=renderCreatorProfileBody({creator:{id:'author',name:'作者'},works:[work]});
 assert.match(html,/href="\?view=work&amp;id=easywrite"/);
 assert.doesNotMatch(html,/href="\/tools\/easywrite\/"/);
 assert.equal(html.match(/class="work-model-logo"/g).length,2);
 const intro=await renderWorkDetail({id:'easywrite'},{});
 assert.match(intro,/EasyWrite 手写公式/);
 assert.match(intro,/href="\/tools\/easywrite\/\?from=intro"/);
 assert.match(intro,/data-work-id="easywrite"[^]*data-work-comments/);
 assert.doesNotMatch(intro,/<iframe\b|作品不存在/);
});

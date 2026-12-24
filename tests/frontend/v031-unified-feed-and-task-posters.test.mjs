import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {taskPoster} from '../../src/modules/task-poster.js';
import {taskCard} from '../../src/pages/market.js';
import {taskExampleCard} from '../../src/modules/task-example-view.js';
import {renderInfoFeedCards} from '../../src/pages/info-feed.js';
import {renderCommunityResults} from '../../src/pages/community.js';
import {renderWorksHubCards} from '../../src/pages/works-hub.js';

const task={id:'t1',publisher:{name:'小林'},title:'整理复盘报告',description:'交付完整报告。第二句',category:'project',tags:['Python','RAG','分类'],budget:3000,deadline:'7天',status:'matching'};
const read=path=>readFileSync(new URL('../../src/'+path,import.meta.url),'utf8');

test('posters are deterministic and derive six distinct illustrations and three anchor positions',()=>{
 const poster=taskPoster(task);
 assert.equal(poster,taskPoster({...task}));
 for(const term of ['<svg','大任务','¥3,000','交付完整报告','Python','RAG','7天','招募中'])assert.ok(poster.includes(term),term);
 assert.doesNotMatch(poster,/第二句|分类/);
 const themes=['coding','data','content','design','workflow','other'].map(category=>{
  const html=taskPoster({category,id:'same'});
  assert.ok(html.includes('data-poster-theme="'+category+'"'));
  return html.match(/<svg[^>]*>(.+?)<\/svg>/)[1];
 });
 assert.equal(new Set(themes).size,6);
 const anchors=[1,2,3].map(id=>taskPoster({...task,id}).match(/data-poster-variant="(\d)"/)[1]);
 assert.equal(new Set(anchors).size,3);
 assert.match(taskPoster({industry:'analysis'}),/data-poster-theme="data"/);
 assert.match(taskPoster({category:'agent'}),/data-poster-theme="coding"/);
});

test('user text is escaped, the favorite control stays independent and demo tasks are not recruitable',()=>{
 const injected='"><script>alert(1)</script><img src=x>';
 const hostile={...task,id:injected,category:injected,title:injected,description:injected,tags:[injected],deadline:injected,budget:injected};
 const html=taskCard(hostile,{isFavorite:()=>true});
 assert.doesNotMatch(html,/<script|<img|\bonclick=/i);
 assert.ok((html.match(/&lt;script&gt;/g)||[]).length>=7);
 assert.match(html,/面议/);
 assert.match(html,/data-card-reader=/);assert.match(html,/data-task-id=/);
 assert.match(html,/<h3><a[^>]*data-route/);
 assert.match(html,/rd-card-actions[^]*data-action="favorite" data-kind="task" data-id="[^"]+"[^>]+aria-pressed="true"/);
 const demo=taskExampleCard(task);
 assert.match(demo,/data-demo-task-id="t1"/);
 assert.match(demo,/演示示例[^]*觅解示例/);
 assert.doesNotMatch(demo,/招募中|data-action="favorite"|data-action="contact"/);
});

test('shared gallery shell caps at four equal columns and only the visual has a frame',()=>{
 const css=read('styles/portal.css');
 assert.match(css,/body\[data-portal-section\]:not\(\[data-portal-section=""\]\) #main-content/);
 assert.match(css,/--portal-content-max:\s*1440px/);
 assert.match(css,/--feed-grid-width:\s*min\(var\(--portal-content-max\), 100%\)/);
 assert.match(css,/--community-shell-width:\s*min\(var\(--portal-content-max\), 100%\)/);
 assert.doesNotMatch(css,/--feed-columns:\s*[5-9]/);
 assert.match(css,/\.community-card,\.works-hub-card,\.info-stream-card,\.task-card,\.demo-task-card\) \{\s*border: 0; background: transparent; box-shadow: none;/);
 assert.match(css,/\.community-card-cover,\.works-hub-card-media,\.info-stream-cover,\.task-poster-frame\)[^{]*\{[^}]*border: 1px solid[^}]*border-radius: var\(--feed-media-radius/);
 const versions={portal:'0.40.0','portal-surfaces':'0.50.0','task-plaza':'0.33.0',community:'0.53.0',discover:'0.50.0','works-hub':'0.45.0'};
 for(const [name,version] of Object.entries(versions))assert.ok(read('index.html').includes('styles/'+name+'.css?v='+version+'"'),name);
 const badgeCss=read('styles/creator-profile.css');
 assert.match(badgeCss,/\.school-badge\{[^}]*align-items:center;justify-content:center/);
 assert.match(badgeCss,/\.school-badge-overlay\{[^}]*overflow:hidden/);
 const worksCss=read('styles/works-hub.css');
 assert.match(worksCss,/\.works-hub-card-footer \.creator-avatar-with-badge \.school-badge-overlay img\{width:100%;height:100%\}/);
});

test('feeds reduce cards to a cover, heading and one attribution row while preserving original media',()=>{
 const cover={src:'assets/portal/source-images/chart.png',kind:'project_image',sourceUrl:'https://example.org/chart',credit:'Author'};
 const info=renderInfoFeedCards([{kind:'news',id:'n1',title:'新闻',source:{name:'来源'},infoMedia:{id:'n1',cover,summary:'正文摘要'}}],{view:'info'});
 assert.match(info,/info-stream-cover[^]*新闻[^]*mobile-card-feed-line/);
 assert.doesNotMatch(info,/来源与说明|AI资讯|正文摘要|info-stream-(nature|evidence|excerpt)/);
 const post={id:'post1',topic:'tools',title:'提问',author:{name:'读者'},images:[],excerpt:'实际问题'};
 const community=renderCommunityResults({items:[post,{...post,id:'post2',images:[{id:'a',url:'/a.jpg'},{id:'b',url:'/b.jpg'}]}]},{view:'community'});
 assert.match(community,/community-note-poster[^]*实际问题/);assert.match(community,/2 图/);
 assert.doesNotMatch(community,/community-topic|community-excerpt|community-card-tags/);
 const works=renderWorksHubCards([{item:{id:'old',title:'旧案例',industryId:'research'},category:'research',sub:'science',type:'case'}]);
 assert.match(works,/works-hub-card-media[^]*works-case-preview[^]*works-hub-card-footer/);
 assert.doesNotMatch(works,/去任务广场招募同类开发|works-hub-card-summary|works-card-model-logos/);
 const creator=renderWorksHubCards([{item:{id:'creator-work',title:'作者案例'},isCreatorWork:true}]);
 assert.match(creator,/href="\?view=work&amp;id=creator-work"/);
 assert.match(creator,/works-card-model-logos[^]*openai\.svg/);
 assert.doesNotMatch(creator,/mode=try/);
});

test('task and article links open independent mobile pages, including history restoration',()=>{
 const source=read('modules/redesign.js');
 assert.match(source,/const cardSourceView=\{task:'market',article:'info'\}/);
 assert.match(source,/if\(readerViewport\.matches\)\{nav\.focus\(\{preventScroll:true\}\);return navigate\(target\)/);
 assert.match(source,/const allowCardReader=!isMobileViewport;/);
 assert.match(source,/fromHistory&&allowCardReader\?history\.state\?\.cardReader:null/);
 assert.match(source,/readerView\(c.route\)\|\|c.route.view==='task'&&cardReader/);
});
test('legacy case cards show available counts only',()=>{
 const row={item:{id:'legacy',industryId:'research',title:'案例'},category:'research',sub:'science',type:'case'};
 assert.doesNotMatch(renderWorksHubCards([row]),/works-card-stars/);
 row.item.usesCount=14;
 assert.match(renderWorksHubCards([row]),/使用 14/);
 row.item.starsCount=5;
 assert.match(renderWorksHubCards([row]),/★ 5/);
});

test('mobile Dock shares three links on both surfaces, slides locally and clears fixed controls',()=>{
 const js=read('modules/global-dock.js'),css=read('styles/global-dock.css');
 assert.match(js,/view.matchMedia\('\(width <= 1024px\)'\)/);
 assert.match(js,/\(mobile.matches \? frame : desktopSlot\).append\(nav\)/);
 assert.match(js,/\['AI 是什么', 'AI 能够做什么', 'AI 社区'\]/);
 for(const name of ['pointerdown','pointermove','pointerup','pointercancel'])assert.ok(js.includes("nav.addEventListener('"+name+"'"));
 assert.match(js,/links\[target\]\.click\(\)/);
 assert.match(read('tools/easywrite/easywrite.js'),/dock\.nav\.querySelector\('\[data-view="works"\]'\)/);
 assert.match(css,/grid-template-columns: repeat\(3, minmax\(0, 1fr\)\)/);
 assert.match(css,/grid-template-columns: repeat\(2, var\(--dock-hit\)\) minmax\(0, 1fr\) repeat\(2, var\(--dock-hit\)\)/);
 assert.match(css,/identity-button, \.dock-login\) \{\s*grid-area: 1 \/ 1;/);
 assert.match(css,/button\.dock-theme \{\s*grid-area: 1 \/ 2;/);
 assert.match(css,/#global-search \{ grid-area: 1 \/ 3;/);
 assert.match(css,/dock-icon-link\[data-dock-messages\] \{ grid-area: 1 \/ 4;/);
 assert.match(css,/dock-icon-link:not\(\[data-dock-messages\]\) \{ grid-area: 1 \/ 5;/);
 assert.match(css,/touch-action: pan-y pinch-zoom/);
 assert.match(css,/--dock-drag, var\(--dock-position/);
 assert.ok(read('modules/redesign.js').includes("toggleAttribute('data-mobile-reading',Boolean(isMobileReader||content.querySelector(':scope > .mobile-reader, :scope > [data-mobile-reader]')))"));
 assert.match(css,/rooms[^]*data-mobile-reading[^]*> #global-nav \{ display: none/);
 assert.match(css,/info-back-to-top[^\n]*var\(--section-tabs-bottom\)/);
 assert.doesNotMatch(read('styles/portal-surfaces.css'),/#learn-era-nav|--era-dock-height/);
 assert.ok(read('index.html').includes('global-dock.css?v=0.54.0'));
 assert.ok(read('tools/easywrite/index.html').includes('global-dock.css?v=0.40.0'));
});

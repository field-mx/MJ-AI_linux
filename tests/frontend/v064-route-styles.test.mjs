import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {brotliCompressSync, constants} from 'node:zlib';
import {minifyCss, stampRouteStyles, prepareFrontendEntry} from '../../scripts/frontend-entry.mjs';
import {ensureRouteStyles, ensureAuthStyles, routeStylePaths} from '../../src/modules/redesign.js';

const root = new URL('../../src/', import.meta.url);
const source = path => readFileSync(new URL(path, root), 'utf8');
const styles = readdirSync(new URL('styles/', root)).filter(file => file.endsWith('.css')).map(file => 'styles/' + file);
function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'mijie-route-styles-'));
  t.after(() => rmSync(dir, {recursive:true, force:true}));
  mkdirSync(join(dir, 'styles'));
  return dir;
}

test('CSS minification keeps literals, escaped quotes, URLs, descendant selectors and math operators intact', () => {
  const quoted = '"a  b \\" /*literal*/ ;} c"';
  const image = 'url("data:image/svg+xml;utf8,<svg>/*not a comment*/ (  ) </svg>")';
  const url = 'URL(../im\\)age.png?v=1)';
  const css = '/* header */  .a   :hover, .b  >  span {\n' +
    '  content: ' + quoted + '; /* remove me */\n' +
    '  background: ' + image + ', ' + url + ';\n' +
    '  width: calc( 100% - ( var(--gutter) + 2px ) * 2 );\n}';
  const compact = minifyCss(css);
  assert.equal(compact, '.a :hover,.b>span{content:' + quoted + ';background:' + image + ',' + url +
    ';width:calc(100% - (var(--gutter) + 2px) * 2)}');
  assert.equal(minifyCss(compact), compact);
  assert.equal(minifyCss("a {content: '/* ;}   */'; }"), "a{content:'/* ;}   */'}");
  assert.throws(() => minifyCss('a{}/* unclosed'), /Unclosed/);
});

test('one production entry includes the shell, all five feeds, shared controls and reader while meeting both byte limits', t => {
  const dir = fixture(t);
  const paths = ['styles.css', ...styles];
  const originals = paths.map(source);
  for (const [index,path] of paths.entries()) writeFileSync(join(dir,path), minifyCss(originals[index]));
  const html = prepareFrontendEntry(source('index.html'),dir);
  const links = [...html.matchAll(/rel="stylesheet" href="\.\/([^?"]+)\?/g)];
  assert.equal(links.length,1);
  assert.match(links[0][1], /^styles\/entry-[\da-f]{16}\.css$/);
  const body = readFileSync(join(dir,links[0][1]));
  const br = brotliCompressSync(body, {params:{[constants.BROTLI_PARAM_QUALITY]:5}});
  assert.ok(body.length <= 240000, String(body.length));
  assert.ok(br.length <= 45000, String(br.length));
  const css = body.toString();
  for (const selector of ['.app-shell','.global-dock-frame','.learn-journey','.company-atlas','.info-stream',
    '.community-stream','.works-hub-card','.tasks-grid','.mobile-reader','.ranking-tooltip','.creator-link',
    '.mobile-reader-reaction{','body[data-mobile-reading].redesign-active[data-view=post]',
    '.school-badge','#toast-stack .compose-toast','.news-cover img[hidden]','.modal-body']) {
    assert.ok(css.includes(selector), selector);
  }
  assert.doesNotMatch(css,/\.admin-console\s*\{|\.work-editor-form\s*\{|\.leaderboard-hero\s*\{|\.compose-calendar\s*\{/);
  const inventory = originals.join('\n');
  assert.ok((inventory.match(/:has\(/g)||[]).length <= 49);
  assert.doesNotMatch(inventory, /(?:html|body)[^{}]*:has\((?:\.work-studio|\.global-dock-frame|\[data-mobile-reader\]|#redesign-content|#plaza-options)/);
  assert.equal(prepareFrontendEntry(source('tools/easywrite/index.html'),dir),source('tools/easywrite/index.html'));
});

test('creator tabs center when they fit and keep both ends reachable when overflowing', () => {
  const css = minifyCss(source('styles/creator-profile.css'));
  const tabs = css.match(/\.creator-tablist\{([^}]*)\}/)?.[1] || '';
  assert.match(tabs, /(?:^|;)justify-content:safe center(?:;|$)/);
  assert.match(tabs, /(?:^|;)scroll-padding-inline:25%(?:;|$)/);
  assert.match(tabs, /(?:^|;)overflow-x:auto(?:;|$)/);
});

test('the signed-in profile mounts and dispatches the same creator controls, without routing profile forms to the creator editor', async () => {
  const router = source('modules/redesign.js');
  assert.match(router, /const creatorControlViews = new Set\(\['profile','creator','expert','provider-edit'\]\)/);
  assert.match(router, /creatorControlViews\.has\(route\.view\)[^\n]*\.mountCreatorControls\(/);
  assert.match(router, /creatorControlViews\.has\(v\)[^\n]*\.handleCreatorAction\(/);
  assert.match(router, /\['creator','expert','provider-edit'\]\.includes\(c\.route\.view\)[^\n]*\.handleCreatorSubmit\(/);
  const {handleCreatorAction} = await import('../../src/pages/creator-profile.js');
  const panels = {'#creator-works':{hidden:false}, '#creator-favorites':{hidden:true}};
  const list = {parentElement:{querySelector:id=>panels[id]}, querySelectorAll:()=>tabs};
  const tabs = ['works','favorites'].map(id=>({
    dataset:{action:'creator-tab'}, closest:()=>list, getAttribute:()=> 'creator-'+id,
    setAttribute(name,value) { this[name]=String(value); }
  }));
  for (const active of [1,0]) {
    assert.equal(await handleCreatorAction(tabs[active], {route:{view:'profile'}}), true);
    assert.deepEqual(tabs.map(tab=>tab['aria-selected']), [String(active===0), String(active===1)]);
    assert.deepEqual(tabs.map(tab=>tab.tabIndex), active ? [-1,0] : [0,-1]);
    assert.deepEqual(Object.values(panels).map(panel=>panel.hidden), [active!==0, active!==1]);
  }
});

test('private profile tabs read task data once, defer bookmarks and match direct links with real content', async t => {
  const {renderUnifiedProfile, renderCreatorProfileBody, handleCreatorAction} = await import('../../src/pages/creator-profile.js');
  const user={id:'owner',name:'普通用户'};
  const published={id:'post-task',buyerId:user.id,title:'已发布的本地任务'};
  const accepted={id:'other-task',buyerId:'other',title:'已接单的本地任务'};
  let reads=0, bookmarks=0;
  t.mock.method(globalThis,'fetch',async path=>{
    if(path==='/api/auth/me')return Response.json({user});
    assert.match(path,/^\/api\/me\/news\/bookmarks\?/);
    bookmarks++;
    return Response.json({articleIds:['saved-news'],total:1,pageSize:30});
  });
  const c={user,route:{view:'profile'},abort:new AbortController(),
    get:async path=>path==='/api/me/points'?{balance:10}:{creator:user},
    loadData:async current=>{assert.ok(current());reads++;},
    getState:()=>({data:{demands:[published,accepted]},favorites:new Set([accepted.id])}),
    getAcceptedDemands:()=>[accepted],favoritesList:()=>['saved-model']};
  const html=await renderUnifiedProfile(c.route,c);
  assert.equal(reads,0);
  assert.equal(bookmarks,0);
  assert.doesNotMatch(renderCreatorProfileBody({creator:user},{viewerId:'other'}), /data-profile-lazy|creator-tab-favorites/);
  const names=['accepted','published','favorites'];
  const panels=Object.fromEntries(names.map(id=>['#creator-'+id,{
    isConnected:true,dataset:{profileLazy:id},getAttribute(k){return this[k];},
    setAttribute(k,v){this[k]=v;},removeAttribute(k){delete this[k];}
  }]));
  const list={parentElement:{querySelector:id=>panels[id]},querySelectorAll:()=>tabs};
  const tabs=names.map(id=>({dataset:{action:'creator-tab'},closest:()=>list,getAttribute:()=> 'creator-'+id,setAttribute(){}}));
  for(const [i,id] of names.entries()){
    assert.ok(html.includes('data-profile-lazy="'+id+'"'));
    await handleCreatorAction(tabs[i],c);
    const panel=panels['#creator-'+id];
    assert.equal(panel.hidden,false);
    assert.equal(panel.dataset.profileLazy,undefined);
    assert.equal(panel['aria-busy'],undefined);
    assert.doesNotMatch(panel.innerHTML,/function render|还没有/);
    assert.ok(panel.innerHTML.includes(id==='published'?published.title:accepted.title));
    assert.ok(panel.innerHTML.includes(id==='published'?published.id:accepted.id));
    assert.equal(bookmarks,id==='favorites'?1:0);
  }
  assert.match(panels['#creator-favorites'].innerHTML,/saved-news.*saved-model/);
  await handleCreatorAction(tabs[2],c);
  assert.equal(reads,1);
  assert.equal(bookmarks,1);
  for(const tab of names){
    const direct=await renderUnifiedProfile({view:'profile',tab},{...c,abort:new AbortController()});
    assert.ok(direct.includes(panels['#creator-'+tab].innerHTML));
  }
});

test('every deferred sheet has a release ID, a file on disk, and no eager duplicate', t => {
  const dir = fixture(t), build = '0.64.0-a123456b';
  for (const path of styles) writeFileSync(join(dir,path),minifyCss(source(path)));
  const stamped = stampRouteStyles(source('modules/redesign.js'),dir,build);
  const links = [...stamped.matchAll(/['"]\.\/(styles\/[\w-]+\.css)\?v=([\w.-]+)['"]/g)];
  const html = source('index.html');
  assert.ok(links.length >= 20);
  for (const [,path,id] of links) {
    assert.equal(id,build);
    assert.equal(html.includes(path + '?'),false,path);
    assert.ok(readFileSync(join(dir,path)).length);
  }
  const missing = "'./styles/nonexistent.css?v=old'";
  assert.throws(() => stampRouteStyles(missing,dir,build), /nonexistent/);
  writeFileSync(join(dir,'styles/nonexistent.css'),'');
  assert.throws(() => stampRouteStyles(missing,dir,build), /Empty route CSS/);
  for (const view of ['learn','info','works','community','market']) assert.deepEqual(routeStylePaths({view}),[]);
  for (const [view,expected] of Object.entries({
    'admin-console':['admin-console'], rankings:['leaderboard','ranking-results','agent-model-graph'],
    profile:['profile-hub','creator-profile','users'], 'post-edit':['post-authoring','compose'],
    'work-edit':['work-base','work-creator','compose'], publish:['task-authoring','compose'],
    orders:['trades'], users:['users'], rooms:['messenger','workspace'], 'community-notifications':['inbox','users'],
    work:['work-base','work-creator','work-theme-frames','work-studio','work-comments'],
    article:['discussion'], post:['discussion'], industry:['applications','work-base'],
    info:['application-search','applications']
  })) {
    const paths = routeStylePaths({view,mode:'search'});
    for (const name of expected) assert.ok(paths.some(p=>p.startsWith('./styles/'+name+'.css?v=')),view+' '+name);
  }
});

test('route sheets share in-flight work and cascade order across visits, settle on error or stall and retry', async t => {
  const original = Object.getOwnPropertyDescriptor(globalThis,'document');
  t.after(() => original ? Object.defineProperty(globalThis,'document',original) : delete globalThis.document);
  const links = [{dataset:{},href:'entry.css'}];
  globalThis.document = {
    createElement:tag => {
      assert.equal(tag,'link');
      return {dataset:{}, remove(){links.splice(links.indexOf(this),1);}};
    },
    head:{
      querySelectorAll:() => links,
      insertBefore(node,before) { links.splice(before ? links.indexOf(before) : links.length,0,node); }
    }
  };
  const users = routeStylePaths({view:'users'}), orders = routeStylePaths({view:'orders'});
  let done = false;
  const first = ensureRouteStyles([...users,...orders]).then(()=>{done=true;});
  const second = ensureRouteStyles(users);
  assert.deepEqual(links.map(link=>link.href),[...orders,'entry.css',...users]);
  links.at(-1).onload();
  await second;
  assert.equal(done,false);
  links[0].onerror();
  await first;
  assert.equal(links.length,2);
  const retry = ensureRouteStyles([...orders,...users]);
  assert.equal(links.length,3);
  links[0].onload();
  await retry;
  await ensureRouteStyles([...orders,...users]);
  assert.equal(links.length,3);

  t.mock.timers.enable({apis:['setTimeout']});
  const auth = ensureAuthStyles();
  assert.equal(links.length,4);
  t.mock.timers.tick(9000);
  await auth;
  assert.equal(links.length,3);
  const retried = ensureAuthStyles();
  links.find(row=>row.href.includes('/auth.css')).onload();
  await retried;
  assert.equal(links.length,4);
});

test('navigation awaits renderer and styles together, checks cancellation before commit, and gates login', () => {
  const router = source('modules/redesign.js');
  assert.match(router,/await Promise\.all\(\[activeRenderer\(route,c,freshPostId\),stylesReady\]\);if\(seq!==c\.sequence\)return/);
  assert.match(router,/await stylesReady;if\(seq!==c\.sequence\)return;await bridge\.renderLegacy/);
  assert.match(router,/bridge\.cancelPendingAuth\?\.\(\)/);
  assert.match(source('app.js'),/await ensureAuthStyles\(\);\s*if \(request\.signal\.aborted\) return;[\s\S]*?elements\.authModal\.showModal\(\)/);
});

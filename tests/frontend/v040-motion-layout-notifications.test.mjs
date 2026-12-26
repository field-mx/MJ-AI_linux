import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, mkdtempSync, cpSync, rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {prepareFrontendEntry} from '../../scripts/frontend-entry.mjs';
import {stampFrontendHtml, stampFrontendModule} from '../../scripts/frontend-manifest.mjs';
import {renderSectionNavigation} from '../../src/modules/section-navigation.js';
import {renderCommunity,renderCommunityResults,renderCommunityPost} from '../../src/pages/community.js';
import {renderCommunityNotifications,renderNotificationResults} from '../../src/pages/community-discussion.js';
import {notificationCategories} from '../../src/modules/community-discussion-data.js';
import {toggleSiteTheme} from '../../src/modules/site-theme.js';
import {likeIcon} from '../../src/modules/like-button.js';

const src=path=>readFileSync(new URL('../../src/'+path,import.meta.url),'utf8');
const viewports=[[2560,1440],[1920,1080],[1440,900],[1280,800],[375,812]];
const list=item=>({items:item?[item]:[],page:1,pageSize:20,total:item?1:0,unreadCount:0});

test('v0.40 source entries and production bundle preserve the layout, motion and notification styles',t=>{
  const entry=src('index.html'),tool=src('tools/easywrite/index.html');
  for(const file of ['styles.css','app.js',...['portal','collaboration','discover','trades','sections',
    'community','portal-surfaces','global-dock','work-studio','theme-surfaces','work-comments',
    'motion-primitives','like-button'].map(name=>'styles/'+name+'.css')]){
    const version='0.64.0';
    const lazy=['styles/trades.css','styles/work-studio.css','styles/work-comments.css'].includes(file);
    if(lazy)assert.ok(src('modules/redesign.js').includes(file+'?v='+version+"'"),file);
    else assert.ok(entry.includes(file+'?v='+version+'"'),file);
  }
  for(const file of ['easywrite.js','easywrite.css','dock/work-theme-frames.css'])assert.ok(tool.includes(file+'?v=0.64.0"'),file);
  for(const file of ['dock/global-dock.css','dock/work-comments.css','dock/work-studio.css',
    'dock/motion-primitives.css','dock/like-button.css'])assert.ok(tool.includes(file+'?v=0.64.0"'),file);
  for(const html of [entry,tool])assert.doesNotMatch(html,/<script\b(?![^>]*\bsrc=)|\sonclick\s*=/i);
  // Exercise the real entry generator in isolation, independent of an existing dist directory.
  const dir=mkdtempSync(join(tmpdir(),'mijie-v040-entry-'));
  t.after(()=>rmSync(dir,{force:true,recursive:true}));
  cpSync(new URL('../../src/styles/',import.meta.url),join(dir,'styles'),{recursive:true});
  cpSync(new URL('../../src/styles.css',import.meta.url),join(dir,'styles.css'));
  const buildId='0.40.0-test';
  const html=stampFrontendHtml(prepareFrontendEntry(entry,dir),{buildId});
  const bundle=html.match(/href="\.\/styles\/(entry-[a-f0-9]+\.css)\?v=0\.40\.0-test"/)?.[1];
  assert.ok(bundle);
  const css=readFileSync(join(dir,'styles',bundle),'utf8');
  assert.doesNotMatch(css,/#learn-era-nav|--era-dock-height/);
  assert.doesNotMatch(css,/html[^{}]*data-portal-section[^{}]*\{[^}]*scrollbar-gutter:\s*stable/);
  assert.match(css,/--portal-content-max:\s*1440px/);
  assert.match(css,/width:\s*calc\(100% - 2 \* var\(--portal-gutter\)\)/);
  assert.match(css,/--portal-gutter:\s*12px/);
  assert.match(css,/--ease-spring-snappy:\s*linear\(/);
  assert.match(css,/::view-transition-new\(root\)/);
  assert.match(css,/\.like-burst \.like-heart/);
  assert.match(css,/\.like-ripple \.like-heart/);
  const inbox=src('styles/inbox.css');
  assert.doesNotMatch(css,/\.notification-inbox/);
  assert.match(inbox,/\.notification-row\s*\{[^}]*border-bottom: 1px solid var\(--site-border\)/);
  assert.doesNotMatch(inbox,/\.notification-inbox\s*\{[^}]*(?:max-width|border|box-shadow):/);
  assert.equal((html.match(/app\.js\?v=0\.40\.0-test/g)||[]).length,2);
  for(const [file,dependency] of [
    ['tools/easywrite/easywrite.js','dock/global-dock.js'],['tools/easywrite/easywrite.js','dock/work-comments.js'],
    ['modules/global-dock.js','site-theme.js'],['modules/site-theme.js','motion-primitives.js'],
    ['modules/work-comments.js','like-button.js'],['modules/community-discussion.js','notification-actions.js']
  ])assert.ok(stampFrontendModule(src(file),buildId).includes('./'+dependency+'?v='+buildId+"'"),file);
});

test('all five inbox categories keep the same top navigation and community rail links as the feed',async ()=>{
  const c={user:{id:'owner'},get:async path=>path==='/api/me/friends'?{incomingRequests:[],outgoingRequests:[]}:list()};
  const feed=await renderCommunity({view:'community'},c);
  const sidebarLinks=html=>[...html.match(/<aside class="community-sidebar">[\s\S]*?<\/aside>/)[0].matchAll(/href="([^"]+)"/g)].map(m=>m[1]);
  const nav=renderSectionNavigation({view:'community'});
  assert.equal(renderSectionNavigation({view:'learn'}),'');
  assert.equal(renderSectionNavigation({view:'info'}).replace(/ aria-current="page"| is-active/g,''),nav.replace(/ aria-current="page"| is-active/g,''));
  for(const [category,label] of notificationCategories){
    const route={view:'community-notifications',category};
    const html=await renderCommunityNotifications(route,c);
    assert.equal(renderSectionNavigation(route),nav);
    assert.deepEqual(sidebarLinks(html),sidebarLinks(feed));
    assert.ok(html.includes('aria-current="page">讨论通知'));
    const tabs=html.match(/<nav class="notification-tabs"[\s\S]*?<\/nav>/)[0];
    assert.equal((tabs.match(/<a /g)||[]).length,5);
    assert.ok(tabs.includes('aria-current="page">\n   '+label));
  }
});

test('feed, mobile and desktop reader footers, replies and inbox render the same silent filled heart',()=>{
  const author={id:'author',name:'作者'},publishedAt=new Date().toISOString();
  const item={id:'post',title:'图文',body:'正文',topic:'general',topicName:'交流',author,images:[],publishedAt,liked:true,likeCount:12};
  const reply={id:'comment',body:'评论',author,publishedAt,liked:true,likeCount:12};
  const notification={type:'community_reply',id:'notice',actor:author,available:true,postId:item.id,
    replyId:reply.id,createdAt:publishedAt,readAt:publishedAt,excerpt:reply.body,liked:true,likeCount:12};
  const feed=renderCommunityResults(list(item),{view:'community'});
  const inbox=renderNotificationResults(list(notification),{category:'comments'});
  const outputs=[feed,inbox];
  for(const mobileReaderEnabled of [false,true]){
    const reader=renderCommunityPost(item,[],{c:{mobileReaderEnabled},replies:list(reply)});
    assert.match(reader,/<footer class="community-xhs-footer[^>]*>[\s\S]*data-community-like="post"/);
    assert.match(reader,/data-reply-like="comment"/);
    outputs.push(reader);
  }
  assert.match(inbox,/data-notification-like="comment"/);
  for(const html of outputs){
    assert.ok(html.includes(likeIcon+'<span data-like-count>12</span>'));
    assert.match(html,/like-button is-active"[^>]+aria-pressed="true"/);
    assert.doesNotMatch(html,/like-(burst|ripple|release|retract)|[♥♡]/);
  }
});

test('the radial reveal reaches every corner for both theme directions across the release viewport matrix',async t=>{
  const root={style:{},dataset:{theme:'light'}};
  const window={},meta={},storage=new Map();
  let motion;
  root.animate=(frames,options)=>{motion={frames,options};return {finished:Promise.resolve()};};
  const document={documentElement:root,querySelector:()=>meta,querySelectorAll:()=>[],
    startViewTransition(update){update();return {ready:Promise.resolve(),finished:Promise.resolve()};}};
  for(const [key,value] of Object.entries({document,window,localStorage:{setItem:(k,v)=>storage.set(k,v)}})){
    const prev=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{value,configurable:true});
    t.after(()=>prev?Object.defineProperty(globalThis,key,prev):delete globalThis[key]);
  }
  for(const [width,height] of viewports){
    Object.assign(window,{innerWidth:width,innerHeight:height});
    for(const mode of ['dark','light']){
      const x=width-90,y=30;
      motion=null;
      toggleSiteTheme({detail:1,currentTarget:{getBoundingClientRect:()=>({left:x-20,top:y-20,width:40,height:40})}});
      await Promise.resolve();
      const end=motion.frames.clipPath.at(-1);
      const radius=Number(end.match(/circle\(([\d.]+)px/)[1]);
      assert.ok(end.endsWith(' at '+x+'px '+y+'px)'));
      for(const cx of [0,width])for(const cy of [0,height])assert.ok(radius>=Math.hypot(x-cx,y-cy));
      assert.equal(motion.options.pseudoElement,'::view-transition-new(root)');
      assert.equal(storage.get('mijie.theme'),mode);
      assert.equal(root.dataset.theme,mode);
    }
  }
});

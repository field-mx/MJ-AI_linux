import test from 'node:test';
import assert from 'node:assert/strict';
import {renderWorksHub} from '../../src/pages/works-hub.js';
import {renderWorkDetail,renderWorkDetailBody} from '../../src/pages/work-detail.js';
import {startTestServer} from '../helpers/test-server.mjs';

const id='work_11111111-1111-4111-8111-111111111111';
const media='/api/public/works/media/22222222-2222-4222-8222-222222222222';
const author={id:'stage6-author',name:'示例作者',avatarUrl:'/api/public/community/avatars/stage6-author?v=1',schoolId:'tsinghua',schoolName:'清华大学',major:'计算机科学',headline:'作者介绍'};
const work={id,workCode:'MJ:2612.00001',type:'app',category:'coding',subCategory:'agent',title:'示例作品',summary:'简要效果',description:'完整使用场景',author,starsCount:12,usesCount:4,currentVersion:2};
const top5=Array.from({length:5},(_,index)=>({...work,id:'row-'+index,workCode:index===0?work.workCode:'',title:'排行榜作品 '+(index+1),starsCount:15-index}));
top5[0].demoVideo={url:media,mimeType:'video/webm'};
top5[1].demoVideo={url:media,mimeType:'image/gif'};
top5[2].coverImages=[{url:media,alt:'示例海报'}];

test('the five ranked works drive one-to-one Banner slides and Top 5 rows',async()=>{
 const calls=[];
 const html=await renderWorksHub({}, {get:async path=>{
  calls.push(path);
  if(path.includes('/leaderboard'))return {top5};
  return {items:path.includes('/works')?top5:[]};
 }});
 assert.deepEqual(calls,['/api/public/works?pageSize=50','/api/public/applications','/api/public/works/leaderboard?limit=10','/api/easywrite']);
 const indexes=attr=>[...html.matchAll(new RegExp(attr+'="(\\d)"','g'))].map(match=>Number(match[1]));
 assert.deepEqual(indexes('data-banner-slide'),[0,1,2,3,4]);
 assert.deepEqual(indexes('data-top5-item'),[0,1,2,3,4]);
 assert.match(html,/works-hero-banner[\s\S]*works-top5-strip[\s\S]*works-hub-filters/);
 assert.match(html,/<video class="works-banner-media"[^>]+muted loop playsinline autoplay preload="metadata"/);
 assert.match(html,/data-banner-mute[^>]*>取消静音/);
 assert.match(html,/<img class="works-banner-media"/);
 assert.match(html,/href="\?view=work&amp;id=MJ%3A2612\.00001">查看介绍/);
 assert.match(html,/href="\?view=work&amp;id=row-1">介绍/);
 assert.match(html,/<video class="works-hub-card-cover"[^>]+preload="none"/);
 assert.match(html,/★ 15/);
 assert.match(html,/使用人数 4/);
});

test('an unavailable leaderboard leaves the case wall, counts and category selectors available',async()=>{
 const html=await renderWorksHub({category:'coding'}, {get:async path=>{
  if(path.includes('/leaderboard'))throw new Error('fixture request unavailable');
  return {items:path.includes('/works')?[{...work,demoUrl:'https://demo.example.test'}]:[]};
 }});
 assert.doesNotMatch(html,/works-hero-banner|works-top5-strip/);
 assert.match(html,/works-hub-categories/);
 assert.match(html,/works-hub-subs/);
 assert.match(html,/works-hub-types/);
 assert.match(html,/查看详情/);
 assert.match(html,/在线体验/);
 assert.match(html,/示例作品/);
});

test('the author and tryout are separate theme blocks and preserve social actions and sandbox isolation',async()=>{
 const otherWorks=[{...work,id:'other',workCode:'',title:'作者的另一作品',starsCount:3}];
 const sandbox='/sandbox/works/'+id+'/index.html';
 const calls=[];
 const html=await renderWorkDetail({id:work.workCode,mode:'try'},{user:{id:'viewer'},get:async path=>{
  calls.push(path);
  return path.includes('/creators/')
   ?{creator:{signature:'个人 IP 签名'},viewerState:{following:true}}
   :{work:{...work,runtimeStatus:'static_sandbox',sandboxUrl:sandbox,viewerStarred:true,hostedEligible:true,canTryOnPlatform:true,starRank:1,demoVideo:{url:media,mimeType:'video/mp4'}},author,otherWorks};
 }});
 assert.deepEqual(calls,['/api/public/works/MJ%3A2612.00001','/api/public/creators/stage6-author']);
 const left=html.match(/<aside[^>]+data-theme-block="author_ip"[\s\S]*?<\/aside>/)?.[0];
 const main=html.match(/<section[^>]+data-theme-block="app_stage"[\s\S]*?<\/section>/)?.[0];
 assert.match(html,/data-theme-block="author_ip"[\s\S]*data-theme-block="app_stage"/);
 assert.match(left,/class="work-detail-sidebar"/);
 assert.match(left,/class="community-avatar"/);
 assert.match(left,/school-badge-overlay[\s\S]*alt="清华大学校徽"/);
 assert.match(left,/计算机科学/);
 assert.match(left,/个人 IP 签名/);
 assert.match(left,/data-action="work-toggle-follow"[^>]+aria-pressed="true"[^>]*>已关注/);
 assert.match(left,/data-action="creator-message"[^>]*>私信/);
 assert.match(left,/view=direct-help&amp;target=stage6-author/);
 assert.match(left,/view=creator&amp;id=stage6-author/);
 assert.match(left,/作者的另一作品[\s\S]*★ 3/);
 assert.match(html,/data-action="work-toggle-star" aria-pressed="true"[\s\S]*data-work-stars>12/);
 assert.match(html,/使用人数 <strong data-work-uses aria-live="polite">4/);
 assert.match(html,/防抄袭存证记录/);
 assert.match(main,/data-work-intro tabindex="-1" hidden>[\s\S]*<video[^>]+controls muted playsinline[^>]*aria-label="作品演示视频"[\s\S]*data-theme-block="demo_gallery"/);
 assert.match(main,/<iframe class="work-sandbox-iframe" src="\/sandbox\/works\/[^"]+\/index\.html" sandbox="allow-scripts allow-forms"/);
 assert.doesNotMatch(main,/allow-same-origin/);
});

test('legacy author details, queued packages, and validated external alternatives use existing routes',async()=>{
 const html=await renderWorkDetail({id},{get:async path=>{
  if(path.includes('/creators/'))throw new Error('profile unavailable');
  return {work:{...work,runtimeStatus:'queued_for_sandbox',starRank:17,packageFile:{id:'fixture'},repoUrl:'https://git.example.test/project',installPrompt:'Example command'},author};
 }});
 assert.match(html,/作者介绍/);
 assert.match(html,/aria-pressed="false"[^>]*>关注/);
 assert.match(html,/当前 Star 排名第 17 名 · 仅前 10 开放平台直接体验/);
 assert.match(html,/href="\/api\/public\/works\/MJ%3A2612\.00001\/package">下载源码压缩包 \(\.zip\)/);
 assert.match(html,/href="https:\/\/git\.example\.test\/project" target="_blank" rel="noopener noreferrer"/);
 assert.match(html,/data-action="work-copy-prompt"/);
 const external=renderWorkDetailBody({work:{...work,demoUrl:'https://play.example.test/try',allowDemoEmbed:true,canTryOnPlatform:true,starRank:3,videoUrl:'https://media.example.test/demo.webm'}},{mode:'try'});
 assert.match(external,/src="\/api\/public\/works\/MJ%3A2612\.00001\/embed\/media" sandbox="allow-scripts allow-forms"/);
 assert.match(external,/src="\/api\/public\/works\/MJ%3A2612\.00001\/embed\/tryout" sandbox="allow-scripts allow-forms"/);
 assert.match(external,/href="https:\/\/play\.example\.test\/try" target="_blank" rel="noopener noreferrer"/);
 const hosted=renderWorkDetailBody({work:{...work,runtimeStatus:'top10_hosted',hostedEligible:true,canTryOnPlatform:true,starRank:4,sandboxUrl:'https://hosted.example.test/run'}},{mode:'try'});
 assert.match(hosted,/Top 10 托管中/);
 assert.match(hosted,/https:\/\/hosted\.example\.test\/run[\s\S]*embed\/tryout/);
 const link=renderWorkDetailBody({work:{...work,demoUrl:'https://play.example.test/try'}});
 assert.match(link,/外部在线体验/);
 assert.doesNotMatch(link,/<iframe\b/);
});

test('display text is escaped in cards and detail, and unsafe URLs are omitted',async()=>{
 const text='说明 <script> “onerror=” & 结束';
 const unsafe={...work,title:text,description:text,summary:text,author:{...author,schoolName:text,major:text},
  demoUrl:'http://invalid.example.test',allowDemoEmbed:true,repoUrl:'https://name:secret@invalid.example.test',downloadUrl:'//invalid.example.test',
  coverImages:[{url:'/unrelated-endpoint',alt:text}]};
 const html=renderWorkDetailBody({work:unsafe,author:unsafe.author});
 const hub=await renderWorksHub({}, {get:async path=>path.includes('/leaderboard')?{top5:[unsafe]}:{items:path.includes('/works')?[unsafe]:[]}});
 for(const body of [html,hub]){
  assert.match(body,/说明 &lt;script&gt; “onerror=” &amp; 结束/);
  assert.doesNotMatch(body,/<script\b|<iframe\b|<[^>]+\sonerror\s*=|invalid\.example\.test|unrelated-endpoint/);
 }
 assert.match(html,/<p>说明 &lt;script&gt; “onerror=” &amp; 结束 · 说明 &lt;script&gt; “onerror=” &amp; 结束<\/p>/);
});

test('the same-origin embed routes only render registered public HTTPS targets under per-origin CSP',async t=>{
 const publicWork={...work,authorId:author.id,status:'published',demoUrl:'https://try.example.test/view?a=1&b=2',allowDemoEmbed:true,
  videoUrl:'https://media.example.test:8443/example.mp4'};
 const server=await startTestServer({businessFixture:{
  sellers:[],demands:[],rooms:[],messages:[],orders:[],portfolios:[], users:[{id:author.id,name:author.name,email:'author@example.test'}],creatorWorks:[publicWork,
   {...publicWork,id:'draft-fixture',workCode:'MJ:2612.00002',status:'draft'},
   {...publicWork,id:'link-only-fixture',workCode:'MJ:2612.00003',allowDemoEmbed:false}]
 }});
 t.after(()=>server.stop());
 const route=(code,kind)=>server.baseUrl+'/api/public/works/'+encodeURIComponent(code)+'/embed/'+kind;
 const tryout=await fetch(route(work.workCode,'tryout')+'?url=https://ignored.example.test');
 assert.equal(tryout.status,200);
 assert.equal(tryout.headers.get('x-frame-options'),'SAMEORIGIN');
 assert.equal(tryout.headers.get('cache-control'),'private, no-store');
 assert.match(tryout.headers.get('content-security-policy'),/default-src 'none'; frame-src https:\/\/try\.example\.test;/);
 assert.match(tryout.headers.get('content-security-policy'),/frame-ancestors 'self'/);
 const markup=await tryout.text();
 assert.match(markup,/src="https:\/\/try\.example\.test\/view\?a=1&amp;b=2" sandbox="allow-scripts allow-forms" referrerpolicy="no-referrer"/);
 assert.doesNotMatch(markup,/ignored|allow-same-origin|<script/);
 const video=await fetch(route(work.workCode,'media'));
 assert.equal(video.status,200);
 assert.match(video.headers.get('content-security-policy'),/media-src https:\/\/media\.example\.test:8443;/);
 assert.match(await video.text(),/<video controls muted playsinline/);
 const head=await fetch(route(work.workCode,'media'),{method:'HEAD'});
 assert.equal(head.status,200);
 assert.equal(await head.text(),'');
 assert.equal((await fetch(route('MJ:2612.00002','tryout'))).status,404);
 assert.equal((await fetch(route('MJ:2612.00003','tryout'))).status,404);
 assert.equal((await fetch(route(work.workCode,'tryout'),{method:'POST'})).status,405);
});

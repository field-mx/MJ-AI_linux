import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {scryptSync} from 'node:crypto';
import {lstatSync,readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {promisify} from 'node:util';
import test from 'node:test';
import {communityJobSocket} from '../../server/content/community-editorial-jobs.mjs';
import {planDailyCommunityPost} from '../../server/content/community-editorial.mjs';
import {startTestServer} from '../helpers/test-server.mjs';

const root=resolve(import.meta.dirname,'../..'),execute=promisify(execFile);
const sources=[{id:'first',name:'项目公开原文'},{id:'second',name:'公开机构资料'}];
const news=(id,url,title,summary,time)=>({id,sourceId:id,canonicalUrl:url,displayTitle:title,summary,published:true,dataMode:'live_cache',publishedAt:new Date(time).toISOString()});
const articleA=ms=>news('first','https://mijie-source-a.example/notes?utm_source=test','AI 助手如何整理一段协作流程','项目团队接入事实核对表，只自动填写能点回原始记录的字段。',ms);
const articleB=ms=>news('second','https://mijie-source-b.example/report','公开 AI 评测报告说明测试集构成','评测团队采用两组难度不同的测试集，分别对照模型的错误次数。',ms);
const feed=(rows)=>({
 contentSchemaVersion:1,sources,news:[],models:[],rankings:[],priceOffers:[],industries:[],applications:[],
 timeline:rows.map(row=>({...row,kind:'official-release',title:row.displayTitle,eventDate:row.publishedAt.slice(0,10),sourceName:sources.find(s=>s.id===row.sourceId).name,sourceSnapshot:{url:row.canonicalUrl,publishedAt:row.publishedAt,excerpt:row.summary}})),
});
const password='Fixture123456',salt='community-editor-test',user={id:'community-member',email:'community-member@example.test',name:'社区真实测试用户',passwordSalt:salt,passwordHash:scryptSync(password,salt,64).toString('hex')};

test('the digest requires useful recent original sources and persists title/URL deduplication at the Beijing day boundary',()=>{
 const date=Date.parse('2026-11-25T01:10:00.000Z');
 const first=articleA(date-1),second=articleB(date-2),bad=news('second','https://mijie-source-c.example/rumor','未证实的 AI 模型传言','有人传言模型开放。',date-1);
 assert.equal(planDailyCommunityPost(feed([first,{...second,canonicalUrl:first.canonicalUrl},bad]),[],date).post.sources.length,1);
 assert.equal(planDailyCommunityPost({...feed([]),news:[first,second]},[],date).status,'not-enough-new-sources');
 const filler={...first,summary:'可结合原文了解具体方法、适用场景和使用条件。'};
 assert.equal(planDailyCommunityPost(feed([filler]),[],date).status,'not-enough-new-sources');
 assert.equal(planDailyCommunityPost(feed([first,articleB(date-4*86400000)]),[],date).post.sources.length,1);
 const plan=planDailyCommunityPost(feed([first,second,bad]),[],date);
 assert.equal(plan.status,'ready');
 assert.equal(plan.post.id,'mijie-daily-2026-11-25');
 assert.match(plan.post.body,/原文短摘：.*原始记录/);
 assert.match(plan.post.body,/原文短摘：.*错误次数/);
 assert.equal(plan.post.sources[0].url,'https://mijie-source-a.example/notes');
 assert.equal(planDailyCommunityPost(feed([first,second]),[{id:plan.post.id}],date).status,'already-published');
 const prior={id:plan.post.id,authorId:'mijie-community-bot',sourceLinks:plan.post.sources,digestSourceKeys:plan.post.digestSourceKeys};
 assert.equal(planDailyCommunityPost(feed([{...first,canonicalUrl:'https://different-host.example/'} ,second]),[prior],date+86400000).status,'not-enough-new-sources');
 assert.equal(planDailyCommunityPost({...feed([first,second]),readError:'bad cache'},[],date).status,'content-unavailable');
});

test('socket-only editions are idempotent, discussable, and cannot be impersonated; failed preconditions do not rewrite business data',async t=>{
 process.env.COMMUNITY_EDITORIAL_JOBS_ENABLED='1';
 const memberStore={users:[user],sellers:[],demands:[],rooms:[],messages:[],orders:[],portfolios:[],doNotChange:{sentinel:'unchanged'}};
 const s=await startTestServer({businessFixture:memberStore,contentFixture:feed([])});
 delete process.env.COMMUNITY_EDITORIAL_JOBS_ENABLED;
 t.after(s.stop);
 const sock=communityJobSocket(s.paths.dir),command=async flag=>JSON.parse((await execute(process.execPath,[root+'/scripts/publish-community-editorial.mjs',flag,'--store',s.paths.business],{cwd:root})).stdout);
 for(let i=0;i<25;i++){try{lstatSync(sock);break;}catch(error){if(error.code!=='ENOENT'||i===24)throw error;await new Promise(r=>setTimeout(r,40));}}
 assert.equal(lstatSync(resolve(sock,'..')).mode&0o777,0o700);
 assert.equal(lstatSync(sock).mode&0o777,0o600);
 const call=(path,method='GET',body,cookie)=>fetch(s.baseUrl+path,{method,headers:{'content-type':'application/json',origin:s.baseUrl,...(cookie?{cookie}:{})},...(body?{body:JSON.stringify(body)}:{})});
 const initial=readFileSync(s.paths.business,'utf8');
 const remote=await call('/daily','POST');assert.match(remote.headers.get('content-type'),/text\/html/);
 assert.equal(readFileSync(s.paths.business,'utf8'),initial); // static fallback cannot publish
 assert.equal((await call('/api/public/community/posts','POST',{})).status,405);
 const seed=await command('--seed');
 assert.ok(seed.added>=6);
 const before=readFileSync(s.paths.business,'utf8');
 assert.equal((await command('--seed')).status,'unchanged');
 assert.equal((await command('--daily')).status,'not-enough-new-sources');
 assert.equal(readFileSync(s.paths.business,'utf8'),before);
 const fixture=feed([articleA(Date.now()-10000),articleB(Date.now()-20000)]);
 writeFileSync(s.paths.content,JSON.stringify(fixture));
 const dry=await command('--dry-run');
 assert.equal(dry.status,'ready');assert.equal(dry.sources,2);
 assert.equal(readFileSync(s.paths.business,'utf8'),before);
 const daily=await command('--daily');
 assert.equal(daily.added,1);assert.equal(daily.postIds[0],dry.postId);
 const after=readFileSync(s.paths.business,'utf8');
 assert.equal((await command('--daily')).status,'already-published');
 assert.equal(readFileSync(s.paths.business,'utf8'),after);
 const json=JSON.parse(after);
 assert.deepEqual(json.doNotChange,memberStore.doNotChange);
 assert.ok(json.users.some(x=>x.id===user.id&&x.passwordHash===user.passwordHash));
 for(const actor of json.users.filter(x=>x.communityPlatformRole))for(const k of ['email','passwordHash','passwordSalt'])assert.ok(!actor[k]);
 const publicFeed=await (await call('/api/public/community/posts?format=all')).json();
 assert.ok(publicFeed.items.some(p=>p.editorial&&!p.automation));
 const robot=publicFeed.items.find(p=>p.id===dry.postId);
 assert.equal(robot.automation,true);assert.equal(robot.sourceLinks.length,2);
 assert.match(robot.cover.alt,/图/);
 const cover=await call(robot.cover.url);
 assert.equal(cover.status,200);assert.equal(cover.headers.get('content-type'),'image/png');
 const botLogin=await call('/api/auth/login','POST',{email:'mijie-community-bot@example.test',password});
 assert.equal(botLogin.status,401);assert.ok(!botLogin.headers.getSetCookie().some(value=>value.startsWith('mijie_session=')));
 const login=await call('/api/auth/login','POST',{email:user.email,password});
 assert.equal(login.status,200);
 const cookie=login.headers.getSetCookie().find(x=>x.startsWith('mijie_session=')).split(';')[0];
 const replyPost='/api/me/community/replies/community-editor-reply';
 const postRequest={actorId:user.id,requestId:'community-post-request',expectedVersion:0,title:'我的无图新帖子',topic:'general',body:'这是一条由普通用户正式发布的文字帖。',imageIds:[],status:'published'};
 assert.equal((await call('/api/me/community/posts/editorial-spoof-test','PUT',postRequest,cookie)).status,403);
 assert.equal((await call('/api/me/community/posts/community-text-post','PUT',{...postRequest,automation:true},cookie)).status,400);
 assert.equal((await call('/api/me/community/posts/community-text-post','PUT',postRequest,cookie)).status,200);
 const text=await (await call('/api/public/community/posts/community-text-post')).json();
 assert.ok(!('automation' in text.item));
 assert.equal((await call('/api/me/community/follows/'+robot.author.id,'PUT',{following:true},cookie)).status,404);
 const reply=await call(replyPost,'PUT',{actorId:user.id,requestId:'community-reply-request',expectedVersion:0,postId:robot.id,body:'看到引用了测试集的介绍。',status:'published'},cookie);
 assert.equal(reply.status,200);
 const discussion=await (await call('/api/public/community/posts/'+robot.id+'/discussion')).json();
 assert.equal(discussion.replies.total,1);
 assert.equal(discussion.item.automation,true);
 assert.equal(JSON.parse(readFileSync(s.paths.business,'utf8')).communityNotifications.length,0);
});

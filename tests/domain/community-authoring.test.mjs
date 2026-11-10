import test from 'node:test';import assert from 'node:assert/strict';
import {enabledCommunityActor,ownCommunityPosts,saveCommunityPost,prepareCommunityUpload,commitCommunityUpload,ownCommunityMedia,reportCommunityPost,adminCommunityReports,moderateCommunityReport,adminCommunityReportMedia} from '../../server/domain/community-authoring.mjs';
import {publicCommunityPosts,publicCommunityPost,resolveCommunityMedia} from '../../server/domain/community.mjs';
const now='2026-11-11T00:00:00.000Z',later='2026-11-11T00:01:00.000Z';
let counter=0;const key=()=>`request_${String(++counter).padStart(16,'0')}`,postId=()=>`post_${String(++counter).padStart(16,'0')}`;
const fixture=()=>({users:[{id:'writer',name:'测试作者'},{id:'other',name:'第二测试作者'},{id:'operator',name:'测试运营',isAdmin:true,emailVerifiedAt:now},{id:'demo',name:'测试演示',isAdmin:true,isDemo:true,emailVerifiedAt:now},{id:'unverified',name:'未验证测试运营',isAdmin:true},{id:'disabled',name:'停用测试运营',isAdmin:true,emailVerifiedAt:now,disabledAt:now}],messages:[{id:'keep-private-message',body:'PRIVATE'}]});
const body=(patch={})=>({actorId:'writer',requestId:key(),expectedVersion:0,title:'明确测试文字',body:'测试正文，不是真实用户内容。',topic:'practice',imageIds:[],status:'published',...patch});
const create=(s,patch={})=>saveCommunityPost(s,'writer',postId(),body(patch),now);
const bad=(fn,status)=>assert.throws(fn,e=>e.status===status);
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jvZkAAAAASUVORK5CYII=','base64');
const upload=(patch={})=>({actorId:'writer',requestId:key(),dataBase64:png.toString('base64'),mimeType:'image/png',width:1,height:1,alt:'明确测试图片',...patch});
const report=(s,id,actor='other')=>reportCommunityPost(s,actor,{actorId:actor,requestId:key(),postId:id,reason:'other',detail:'明确测试举报'},now).item;
const action=(s,r,operation,patch={})=>moderateCommunityReport(s,'operator',r.id,{actorId:'operator',requestId:key(),expectedReportVersion:r.version,expectedPostVersion:s.communityPosts.find(p=>p.id===r.postId).version,action:operation,note:'明确测试处理说明',...patch},later);

test('enabled real members can author without an operator email flag; disabled/demo never gain author or admin access',()=>{
 const s=fixture();assert.equal(enabledCommunityActor(s,'writer').id,'writer');assert.equal(ownCommunityPosts(s,'writer').canModerate,false);assert.equal(ownCommunityPosts(s,'operator').canModerate,true);
 for(const actor of ['disabled','demo']){bad(()=>ownCommunityPosts(s,actor),403);bad(()=>saveCommunityPost(s,actor,postId(),body({actorId:actor})),403);bad(()=>adminCommunityReports(s,actor),403);}
 for(const actor of ['writer','unverified'])bad(()=>adminCommunityReports(s,actor),403);
 bad(()=>create(s,{actorId:'other'}),403);bad(()=>enabledCommunityActor(s,'absent'),401);
});

test('publication requires a valid fresh public author name without blocking private reading or sparse withdrawal',()=>{
 for(const name of ['', '   ', 'x'.repeat(81), null, 123]){const s=fixture(),a=create(s);s.users[0].name=name;
  assert.equal(ownCommunityPosts(s,'writer').items[0].isPublic,false);assert.equal(ownCommunityPosts(s,'writer',{},a.item.id).item.body,a.item.body);assert.equal(publicCommunityPosts(s).total,0);
  bad(()=>create(s),400);bad(()=>saveCommunityPost(s,'writer',a.item.id,body({expectedVersion:1})),400);assert.equal(s.communityPosts.length,1);
  assert.equal(saveCommunityPost(s,'writer',a.item.id,{actorId:'writer',requestId:key(),expectedVersion:1,status:'withdrawn'},later).item.status,'withdrawn');
 }
 const s=fixture();s.users[0].name='合格未额外验证的作者';assert.equal(s.users[0].emailVerifiedAt,undefined);assert.equal(create(s).item.isPublic,true);
});

test('publish/edit/withdraw preserve first publication and unrelated business; success replay returns current state',()=>{
 const s=fixture(),id=postId(),input=body(),a=saveCommunityPost(s,'writer',id,input,now);assert.equal(a.item.isPublic,true);assert.equal(a.item.version,1);assert.equal(s.communityPosts[0].isTest,false);
 s.communityPosts[0].futureReplies={keep:'later T11 fact'};
 const edit=body({expectedVersion:1,title:'新版测试标题'}),b=saveCommunityPost(s,'writer',id,edit,later);assert.equal(b.item.publishedAt,now);assert.equal(b.item.updatedAt,later);assert.equal(b.item.version,2);
 const replay=saveCommunityPost(s,'writer',id,input,later);assert.equal(replay.replayed,true);assert.equal(replay.item.title,'新版测试标题');assert.equal(replay.item.version,2);assert.equal(s.communityOperations.length,2);
 const withdrawn=saveCommunityPost(s,'writer',id,{actorId:'writer',requestId:key(),expectedVersion:2,status:'withdrawn'},later);assert.equal(withdrawn.item.status,'withdrawn');bad(()=>publicCommunityPost(s,id),404);
 assert.deepEqual(s.communityPosts[0].futureReplies,{keep:'later T11 fact'});assert.equal(s.messages.length,1);
 const restored=saveCommunityPost(s,'writer',id,body({expectedVersion:3}),later);assert.equal(restored.item.publishedAt,now);assert.equal(restored.item.version,4);
});

test('owner, fixed id, optimistic version and immutable normalized idempotency fingerprint are enforced',()=>{
 const s=fixture(),id=postId(),input=body();saveCommunityPost(s,'writer',id,input,now);
 bad(()=>saveCommunityPost(s,'other',id,{...input,actorId:'other',requestId:key(),expectedVersion:1}),403);
 bad(()=>saveCommunityPost(s,'writer',id,body({expectedVersion:0})),409);
 bad(()=>saveCommunityPost(s,'writer',id,{...input,title:'changed under original key'}),409);
 bad(()=>saveCommunityPost(s,'writer','short',body()),400);bad(()=>create(s,{status:'withdrawn'}),400);
 const before=s.communityPosts.length;bad(()=>create(s,{isTest:true}),400);assert.equal(s.communityPosts.length,before);
 for(const patch of [{title:''},{body:null},{topic:'unknown'},{imageIds:['../file']},{imageIds:['x','x']},{expectedVersion:-1},{expectedVersion:'0'},{requestId:'x'}])bad(()=>create(s,patch),400);
 const record=s.communityPosts[0];record.id='legacy';assert.equal(ownCommunityPosts(s,'writer',{},'legacy').item.id,'legacy');
});

test('sparse withdrawal preserves reliable text and dates and no-op writes do not claim a content change',()=>{
 const s=fixture(),a=create(s),count=s.communityOperations.length;
 const input=body({expectedVersion:1}),noChange=saveCommunityPost(s,'writer',a.item.id,input,later);assert.equal(noChange.changed,false);assert.equal(noChange.item.updatedAt,now);assert.equal(noChange.item.version,1);assert.equal(s.communityOperations.length,count+1);assert.deepEqual(s.communityOperations.find(x=>x.requestId===input.requestId).costs,['postWrite']);
 const withdrawn=saveCommunityPost(s,'writer',a.item.id,{actorId:'writer',requestId:key(),expectedVersion:1,status:'withdrawn'},later);assert.equal(withdrawn.item.body,a.item.body);assert.equal(withdrawn.item.publishedAt,now);
});

test('publish quota counts first publication and reactivation, while edits use the separate write quota',()=>{
 const s=fixture();const first=create(s);for(let i=0;i<4;i++)create(s);bad(()=>create(s),429);
 const retryRequest=s.communityOperations.find(x=>x.targetId===first.item.id).requestId;const original=body({requestId:retryRequest});const fingerprintMismatch=()=>saveCommunityPost(s,'writer',first.item.id,original,now);
 assert.equal(saveCommunityPost(s,'writer',first.item.id,original,now).replayed,true);
 for(let i=0;i<55;i++)saveCommunityPost(s,'writer',first.item.id,body({expectedVersion:i+1,title:'测试编辑'+i}),now);
 bad(()=>saveCommunityPost(s,'writer',first.item.id,body({expectedVersion:56,title:'超过测试窗口'}),now),429);
 assert.equal(saveCommunityPost(s,'writer',first.item.id,body({expectedVersion:56,title:'新的窗口'}),'2026-11-11T00:10:00.001Z').changed,true);
 assert.equal(s.communityPosts.length,5);void fingerprintMismatch;
});

test('technical receipt retention is bounded by actor/day without pruning reports or moderation facts',()=>{
 const s=fixture(),a=create(s);s.communityReports=[{id:'preserved-report',createdAt:'2020-01-01T00:00:00Z'}];s.communityModerationEvents=[{id:'preserved-audit'}];
 let last;for(let i=0;i<520;i++){last=Date.parse(now)+(i+1)*660000;saveCommunityPost(s,'writer',a.item.id,body({expectedVersion:1}),last);}
 assert.equal(s.communityOperations.length,500);assert.equal(s.communityReports.length,1);assert.equal(s.communityModerationEvents.length,1);
 const recent=body({expectedVersion:1});saveCommunityPost(s,'writer',a.item.id,recent,last);assert.equal(saveCommunityPost(s,'writer',a.item.id,recent,last).replayed,true);
 const final=body({expectedVersion:1});saveCommunityPost(s,'writer',a.item.id,final,'2027-01-01T00:00:00Z');assert.equal(s.communityOperations.length,1);assert.equal(s.communityReports.length,1);
});

test('strict image data validates actual bytes; uploads remain private and exact retry neither writes nor consumes quota',()=>{
 const s=fixture(),input=upload(),prepared=prepareCommunityUpload(input);let writes=0;const saved=commitCommunityUpload(s,'writer',prepared,now,()=>writes++);
 assert.equal(saved.image.mimeType,'image/png');assert.match(saved.image.url,/^\/api\/me\/community\/media\//);assert.equal(writes,1);assert.equal(commitCommunityUpload(s,'writer',prepared,now,()=>writes++).replayed,true);assert.equal(writes,1);assert.equal(s.communityOperations.length,1);
 bad(()=>ownCommunityMedia(s,'other',saved.image.id),404);bad(()=>resolveCommunityMedia(s,saved.image.id),404);
 const p=create(s,{imageIds:[saved.image.id]});assert.equal(resolveCommunityMedia(s,saved.image.id).ownerId,'writer');
 bad(()=>create(s,{imageIds:['missing']}),403);const privateDTO=ownCommunityPosts(s,'writer',{},p.item.id);assert.doesNotMatch(JSON.stringify(privateDTO),/contentHash|requestId|fingerprint|password/);
 for(const patch of [{dataBase64:'data:image/png;base64,'+input.dataBase64},{dataBase64:input.dataBase64+'\n'},{dataBase64:'AB=='},{mimeType:'image/svg+xml'},{width:2},{width:'1'},{height:0},{alt:'a'.repeat(201)}])bad(()=>prepareCommunityUpload(upload(patch)),400);
 bad(()=>prepareCommunityUpload(upload({dataBase64:Buffer.alloc(8*1024*1024).toString('base64')})),400);
});

test('media persistence failure and upload quota never manufacture metadata; alien actor cannot consume a receipt',()=>{
 const s=fixture(),prepared=prepareCommunityUpload(upload());assert.throws(()=>commitCommunityUpload(s,'writer',prepared,now,()=>{throw Error('isolated disk failure');}));assert.equal(s.communityMedia,undefined);assert.equal(s.communityOperations,undefined);
 bad(()=>commitCommunityUpload(s,'other',prepared,now),403);for(let i=0;i<20;i++)commitCommunityUpload(s,'writer',prepareCommunityUpload(upload()),now);bad(()=>commitCommunityUpload(s,'writer',prepareCommunityUpload(upload()),now),429);
});

test('reports only snapshot public information and dedupe pending targets without exposing reporter or audit to authors',()=>{
 const s=fixture(),a=create(s);s.communityPosts[0].internalSecret='PRIVATE_POST';const input={actorId:'other',requestId:key(),postId:a.item.id,reason:'rights',detail:'测试说明'};
 const saved=reportCommunityPost(s,'other',input,now);assert.equal(saved.item.status,'pending');assert.equal(reportCommunityPost(s,'other',input,now).replayed,true);
 const duplicate=reportCommunityPost(s,'other',{...input,requestId:key()},now);assert.equal(duplicate.changed,false);assert.equal(s.communityReports.length,1);assert.equal(s.communityOperations.filter(x=>x.costs.includes('report')).length,2);
 const owned=JSON.stringify(ownCommunityPosts(s,'writer'));assert.doesNotMatch(owned,/reporter|测试说明|snapshot|PRIVATE_POST/);
 const admin=adminCommunityReports(s,'operator',{},saved.item.id).item;assert.deepEqual(admin.reporter,{id:'other',name:'第二测试作者'});assert.doesNotMatch(JSON.stringify(admin.snapshot),/internalSecret|PRIVATE_POST|email/);
 s.communityPosts[0].status='withdrawn';bad(()=>reportCommunityPost(s,'writer',{...input,actorId:'writer',requestId:key()},now),404);
});

test('new no-op and duplicate keys cannot flush active rate receipts through the 500-record cap',()=>{
 const s=fixture(),a=create(s);for(let i=0;i<59;i++)saveCommunityPost(s,'writer',a.item.id,body({expectedVersion:1}),now);
 bad(()=>saveCommunityPost(s,'writer',a.item.id,body({expectedVersion:1}),now),429);assert.equal(s.communityOperations.length,60);
 const input={actorId:'other',requestId:key(),postId:a.item.id,reason:'other',detail:''};reportCommunityPost(s,'other',input,now);for(let i=0;i<4;i++)reportCommunityPost(s,'other',{...input,requestId:key()},now);
 assert.equal(reportCommunityPost(s,'other',input,now).replayed,true);bad(()=>reportCommunityPost(s,'other',{...input,requestId:key()},now),429);assert.equal(s.communityReports.length,1);
});

test('moderation has fresh dual versions, audit, hidden protection and restore never forces a withdrawn author public',()=>{
 const s=fixture(),a=create(s),r=report(s,a.item.id);const originalUpdated=a.item.updatedAt;
 const hidden=action(s,r,'hide');assert.equal(hidden.item.currentPost.moderationHidden,true);assert.equal(s.communityPosts[0].updatedAt,originalUpdated);assert.equal(publicCommunityPosts(s).total,0);
 bad(()=>saveCommunityPost(s,'writer',a.item.id,body({expectedVersion:2}),later),409);bad(()=>action(s,r,'dismiss'),409);
 const adminInput={actorId:'operator',requestId:key(),expectedReportVersion:2,expectedPostVersion:2,action:'dismiss',note:'测试忽略'};
 const dismissed=moderateCommunityReport(s,'operator',r.id,adminInput,later);assert.equal(moderateCommunityReport(s,'operator',r.id,adminInput,later).replayed,true);assert.equal(s.communityModerationEvents.length,2);assert.equal(s.communityPosts[0].moderationHidden,true);
 const withdrawn=saveCommunityPost(s,'writer',a.item.id,{actorId:'writer',requestId:key(),expectedVersion:2,status:'withdrawn'},later);const updated=withdrawn.item.updatedAt;
 const restored=action(s,dismissed.item,'restore');assert.equal(restored.item.currentPost.moderationHidden,false);assert.equal(restored.item.currentPost.status,'withdrawn');assert.equal(s.communityPosts[0].updatedAt,updated);assert.equal(s.communityPosts[0].publishedAt,now);bad(()=>publicCommunityPost(s,a.item.id),404);
 assert.equal(ownCommunityPosts(s,'writer',{},a.item.id).item.moderationNote,'明确测试处理说明');assert.equal(s.communityModerationEvents.length,3);
});

test('admin media is confined to that report snapshot, including after withdrawal, not arbitrary private uploads',()=>{
 const s=fixture(),one=commitCommunityUpload(s,'writer',prepareCommunityUpload(upload()),now),two=commitCommunityUpload(s,'writer',prepareCommunityUpload(upload()),now),a=create(s,{imageIds:[one.image.id]}),r=report(s,a.item.id);
 s.communityPosts[0].status='withdrawn';assert.equal(adminCommunityReportMedia(s,'operator',r.id,one.image.id).id,one.image.id);bad(()=>adminCommunityReportMedia(s,'operator',r.id,two.image.id),404);bad(()=>adminCommunityReportMedia(s,'writer',r.id,one.image.id),403);
 const dto=adminCommunityReports(s,'operator',{},r.id).item;assert.equal(dto.snapshot.images[0].url,`/api/admin/community/reports/${r.id}/media/${one.image.id}`);assert.equal(dto.currentPost.body,undefined);
});

test('report and admin rate limits survive native store serialization, while exact success retry does not consume again',()=>{
 let s=fixture();const posts=Array.from({length:5},()=>create(s));for(const p of posts)report(s,p.item.id);s=JSON.parse(JSON.stringify(s));
 // A sixth public target belongs to a different author and is not blocked by writer's publish quota.
 const extra=saveCommunityPost(s,'other',postId(),body({actorId:'other'}),now);bad(()=>report(s,extra.item.id),429);
 let r=s.communityReports[0];for(let i=0;i<60;i++){const result=action(s,r,'dismiss');r=result.item;}bad(()=>action(s,r,'dismiss'),429);assert.equal(s.communityModerationEvents.length,60);
});

import test from 'node:test';import assert from 'node:assert/strict';
import {publicCommunityDiscussion,publicCommunityReply} from '../../server/domain/community-discussion-public.mjs';
import {saveCommunityReply,ownCommunityReplies,communityNotifications,communityNotification,readCommunityNotification} from '../../server/domain/community-discussion.mjs';
import {reportCommunityPost,adminCommunityReports,moderateCommunityReport,adminCommunityReportMedia,communityAuthoringLimits,checkCommunityQuota} from '../../server/domain/community-authoring.mjs';
const at='2026-11-01T00:00:00.000Z',later='2026-11-01T00:01:00.000Z';let serial=0;
const key=()=>`key_${String(++serial).padStart(20,'0')}`,rid=()=>`reply_${String(++serial).padStart(20,'0')}`;
const parent=(id='parent',authorId='a')=>({id,authorId,title:'明确隔离测试父帖',body:'明确隔离测试父帖正文',topic:'practice',status:'published',visibility:'public',imageIds:[],version:1,createdAt:at,publishedAt:at,updatedAt:at});
const fixture=()=>({users:[{id:'a',name:'测试作者甲'},{id:'b',name:'测试作者乙'},{id:'c',name:'测试作者丙'},{id:'operator',name:'测试运营',isAdmin:true,emailVerifiedAt:at},{id:'unverified',name:'测试未验证运营',isAdmin:true},{id:'disabled',name:'测试停用',disabledAt:at,isAdmin:true,emailVerifiedAt:at},{id:'demo',name:'测试演示',isDemo:true,isAdmin:true,emailVerifiedAt:at}],communityPosts:[parent(),parent('other-parent')],messages:[{id:'private-message',text:'PRIVATE_CHAT'}]});
const input=(patch={})=>({actorId:'b',requestId:key(),expectedVersion:0,postId:'parent',body:'明确隔离测试回复正文',replyToId:null,status:'published',...patch});
function create(s,patch={},actor=patch.actorId||'b',now=at){const id=rid(),body=input({...patch,actorId:actor});return {id,body,result:saveCommunityReply(s,actor,id,body,now)};}
const bad=(fn,status)=>assert.throws(fn,e=>e.status===status);
const report=(s,id,actor='a')=>reportCommunityPost(s,actor,{actorId:actor,requestId:key(),postId:'parent',targetType:'reply',replyId:id,reason:'other',detail:'PRIVATE_TEST_REPORT'},at).item;
const moderate=(s,r,action,patch={})=>moderateCommunityReport(s,'operator',r.id,{actorId:'operator',requestId:key(),expectedReportVersion:r.version,expectedPostVersion:s.communityPosts[0].version,expectedReplyVersion:s.communityReplies.find(x=>x.id===r.replyId)?.version||0,action,note:'明确测试作者可见管理说明',...patch},later);

test('legacy stores remain empty without publishing fake discussion and malformed collections fail closed',()=>{
 const s=fixture(),d=publicCommunityDiscussion(s,'parent');assert.equal(d.replies.total,0);assert.equal(d.replies.pageSize,30);assert.equal(ownCommunityReplies(s,'b').total,0);assert.equal(communityNotifications(s,'a').unreadCount,0);
 for(const value of [null,{},[null]]){bad(()=>publicCommunityDiscussion({...s,communityReplies:value},'parent'),503);bad(()=>communityNotifications({...s,communityNotifications:value},'a'),503);}
 bad(()=>publicCommunityDiscussion(s,'missing'),404);bad(()=>publicCommunityDiscussion(s,'parent',{limit:41}),400);bad(()=>publicCommunityDiscussion(s,'parent',{replyId:123}),400);
});

test('reply publication, notifications and receipt are atomic facts with stable original dates and no edit/reactivation notifications',()=>{
 const s=fixture(),r=create(s);assert.equal(r.result.item.isPublic,true);assert.equal(s.communityNotifications.length,1);assert.equal(s.communityNotifications[0].recipientId,'a');assert.equal(s.communityOperations.length,1);
 assert.equal(saveCommunityReply(s,'b',r.id,r.body,later).replayed,true);assert.equal(s.communityNotifications.length,1);assert.equal(s.communityOperations.length,1);
 saveCommunityReply(s,'b',r.id,input({expectedVersion:1,body:'明确测试第二版正文'}),later);assert.equal(s.communityReplies[0].publishedAt,at);assert.equal(s.communityReplies[0].updatedAt,later);assert.equal(s.communityNotifications.length,1);assert.equal(s.communityPosts[0].version,1);assert.equal(s.communityPosts[0].updatedAt,at);
 saveCommunityReply(s,'b',r.id,{actorId:'b',requestId:key(),expectedVersion:2,status:'withdrawn'},later);assert.equal(communityNotifications(s,'a').items[0].available,false);
 saveCommunityReply(s,'b',r.id,input({expectedVersion:3}),later);assert.equal(s.communityNotifications.length,1);assert.equal(s.communityReplies[0].publishedAt,at);assert.equal(s.messages.length,1);
});

test('first publication recipients are parent plus reply-to author, deduplicated and excluding self',()=>{
 const s=fixture();const root=create(s),child=create(s,{replyToId:root.id},'c');const recipients=s.communityNotifications.filter(x=>x.replyId===child.id).map(x=>x.recipientId).sort();assert.deepEqual(recipients,['a','b']);
 const own=create(s,{},'a');assert.equal(s.communityNotifications.filter(x=>x.replyId===own.id).length,0);
 const toParent=create(s,{replyToId:own.id},'c');assert.deepEqual(s.communityNotifications.filter(x=>x.replyId===toParent.id).map(x=>x.recipientId),['a']);
 // Existing explicit demo test posts are readable under T09; demo still never receives a real notification.
 const legacy=fixture();legacy.users[0].isDemo=true;legacy.communityPosts[0].isTest=true;create(legacy);assert.equal(legacy.communityNotifications.length,0);
});

test('fresh author names/roles/actor and ownership rules align with T10, without a member email-verification requirement',()=>{
 for(const name of ['', '   ', 'x'.repeat(81),123]){const s=fixture();s.users[1].name=name;bad(()=>create(s),400);assert.equal(s.communityReplies,undefined);}
 const s=fixture(),r=create(s);assert.equal(s.users[1].emailVerifiedAt,undefined);bad(()=>saveCommunityReply(s,'c',r.id,input({actorId:'c',expectedVersion:1})),403);bad(()=>ownCommunityReplies(s,'c',{},r.id),403);bad(()=>saveCommunityReply(s,'b',rid(),input({actorId:'a'})),403);
 for(const actor of ['disabled','demo']){bad(()=>create(s,{},actor),403);bad(()=>ownCommunityReplies(s,actor),403);bad(()=>communityNotifications(s,actor),403);}
 s.users[1].name=' ';assert.equal(ownCommunityReplies(s,'b').items[0].isPublic,false);assert.equal(publicCommunityDiscussion(s,'parent').replies.total,0);assert.equal(saveCommunityReply(s,'b',r.id,{actorId:'b',requestId:key(),expectedVersion:1,status:'withdrawn'},later).item.status,'withdrawn');
});

test('relation is same-post/current-public on first publish, immutable thereafter, and never copies old target body',()=>{
 const s=fixture(),a=create(s),b=create(s,{replyToId:a.id},'c');const visible=publicCommunityReply(s,'parent',b.id).item;assert.deepEqual(visible.replyTo,{id:a.id,available:true,author:{id:'b',name:'测试作者乙'}});assert.equal(visible.replyTo.body,undefined);
 bad(()=>create(s,{postId:'other-parent',replyToId:a.id}),409);bad(()=>create(s,{replyToId:'missing'}),409);const self=rid();bad(()=>saveCommunityReply(s,'b',self,input({replyToId:self})),400);
 bad(()=>saveCommunityReply(s,'c',b.id,input({actorId:'c',expectedVersion:1,replyToId:null})),400);bad(()=>saveCommunityReply(s,'b',a.id,input({expectedVersion:1,postId:'other-parent'})),400);
 saveCommunityReply(s,'b',a.id,{actorId:'b',requestId:key(),expectedVersion:1,status:'withdrawn'},later);const remaining=publicCommunityDiscussion(s,'parent').replies.items;assert.equal(remaining.length,1);assert.deepEqual(remaining[0].replyTo,{id:a.id,available:false,author:null});bad(()=>create(s,{replyToId:a.id}),409);
 assert.equal(saveCommunityReply(s,'c',b.id,input({actorId:'c',expectedVersion:1,replyToId:a.id,body:'保留关系但不复制不可见正文的测试修改'}),later).item.isPublic,true);
});

test('parent current publication gate covers withdrawal, hidden, disabled and invalid-name authors; own withdrawal remains possible',()=>{
 for(const change of [s=>s.communityPosts[0].status='withdrawn',s=>s.communityPosts[0].moderationHidden=true,s=>s.users[0].disabledAt=at,s=>s.users[0].name='']){const s=fixture(),r=create(s);change(s);bad(()=>publicCommunityDiscussion(s,'parent'),404);bad(()=>create(s),409);const own=ownCommunityReplies(s,'b').items[0];assert.equal(own.parentAvailable,false);assert.equal(own.canPublish,false);assert.equal(own.isPublic,false);if(s.users[0].disabledAt)bad(()=>communityNotifications(s,'a'),403);else assert.equal(communityNotifications(s,'a').items[0].available,false);assert.equal(saveCommunityReply(s,'b',r.id,{actorId:'b',requestId:key(),expectedVersion:1,status:'withdrawn'},later).item.status,'withdrawn');}
 const s=fixture(),r=create(s);s.communityPosts[0].status='withdrawn';assert.equal(communityNotifications(s,'a').unreadCount,1);s.communityPosts[0].status='published';assert.equal(publicCommunityDiscussion(s,'parent').replies.total,1);saveCommunityReply(s,'b',r.id,{actorId:'b',requestId:key(),expectedVersion:1,status:'withdrawn'},later);s.communityPosts[0].moderationHidden=true;s.communityPosts[0].moderationHidden=false;assert.equal(publicCommunityDiscussion(s,'parent').replies.total,0);
});

test('optimistic conflicts and expired technical receipts cannot duplicate first-publication business records',()=>{
 const s=fixture(),r=create(s);bad(()=>saveCommunityReply(s,'b',r.id,{...r.body,body:'same key changed'}),409);bad(()=>saveCommunityReply(s,'b',r.id,input()),409);
 saveCommunityReply(s,'b',r.id,input({expectedVersion:1,body:'测试新版'}),later);const replay=saveCommunityReply(s,'b',r.id,r.body,later);assert.equal(replay.item.version,2);assert.equal(replay.item.body,'测试新版');assert.equal(replay.replayed,true);
 const technicalCount=s.communityOperations.length;bad(()=>saveCommunityReply(s,'b',r.id,r.body,'2027-01-01T00:00:00Z'),409);assert.equal(s.communityReplies.length,1);assert.equal(s.communityNotifications.length,1);assert.equal(s.communityOperations.length,technicalCount);
});

test('public bundle pagination/seek is stable and revisions ignore private, read and unrelated data',()=>{
 const s=fixture();s.communityReplies=Array.from({length:67},(_,i)=>({id:'fixture_reply_'+String(i).padStart(16,'0'),postId:'parent',authorId:'b',body:'明确隔离测试分页'+i,status:'published',replyToId:null,version:1,createdAt:at,publishedAt:new Date(Date.parse(at)+i*1000).toISOString(),updatedAt:new Date(Date.parse(at)+i*1000).toISOString()}));
 const target=s.communityReplies[65].id,d=publicCommunityDiscussion(s,'parent',{replyId:target});assert.equal(d.replies.page,3);assert.equal(d.replies.items.length,7);assert.ok(d.replies.items.some(x=>x.id===target));assert.equal(d.replies.selectedReplyMissing,false);
 const first=publicCommunityDiscussion(s,'parent',{page:1,replyId:target});assert.equal(first.replies.page,1);assert.equal(first.replies.selectedReplyMissing,false);assert.equal(publicCommunityDiscussion(s,'parent',{replyId:'missing'}).replies.selectedReplyMissing,true);
 const revision=publicCommunityDiscussion(s,'parent').revision;s.messages.push({id:'later-private',text:'PRIVATE'});s.users[1].email='PRIVATE';s.communityReplies[0].internal='PRIVATE';s.communityNotifications=[{id:'private-notification',readAt:later}];assert.equal(publicCommunityDiscussion(s,'parent').revision,revision);s.communityReplies[0].body+=' edit';assert.notEqual(publicCommunityDiscussion(s,'parent').revision,revision);
});

test('malformed public reply data fail closed and output never leaks private fields',()=>{
 for(const patch of [{body:null},{version:'1'},{publishedAt:'2026-02-30T00:00:00Z'},{replyToId:123}]){const s=fixture();create(s);Object.assign(s.communityReplies[0],patch);bad(()=>publicCommunityDiscussion(s,'parent'),503);}
 const s=fixture(),r=create(s);s.communityReplies[0].requestFingerprint='PRIVATE';s.communityReplies[0].moderationNote='PRIVATE';assert.doesNotMatch(JSON.stringify(publicCommunityDiscussion(s,'parent')),/PRIVATE|requestId|fingerprint|recipient|password|moderationNote/);assert.equal(publicCommunityReply(s,'parent',r.id).item.author.id,'b');
});

test('notifications persist single-recipient readAt, GET is pure, and marking one does not mark newer records',()=>{
 const s=fixture();create(s);const first=communityNotifications(s,'a').items[0],before=JSON.stringify(s);assert.equal(communityNotifications(s,'a').unreadCount,1);assert.equal(JSON.stringify(s),before);assert.equal(communityNotifications(s,'c').total,0);
 bad(()=>readCommunityNotification(s,'c',first.id,{actorId:'c',requestId:key()},later),404);bad(()=>readCommunityNotification(s,'a',first.id,{actorId:'b',requestId:key()},later),403);
 const request={actorId:'a',requestId:key()};assert.equal(readCommunityNotification(s,'a',first.id,request,later).changed,true);assert.equal(readCommunityNotification(s,'a',first.id,request,later).replayed,true);const originalReadAt=s.communityNotifications[0].readAt;
 create(s,{},'b',later);assert.equal(communityNotifications(s,'a').unreadCount,1);assert.equal(readCommunityNotification(s,'a',first.id,{actorId:'a',requestId:key()},'2027-01-01T00:00:00Z').changed,false);assert.equal(s.communityNotifications[0].readAt,originalReadAt);assert.equal(communityNotifications(JSON.parse(JSON.stringify(s)),'a').unreadCount,1);
});

test('hidden/withdrawn reply notifications retain real unread facts but strip every old preview and actor',()=>{
 const s=fixture(),r=create(s);assert.equal(communityNotifications(s,'a').items[0].excerpt,'明确隔离测试回复正文');s.communityReplies[0].moderationHidden=true;
 const n=communityNotifications(s,'a');assert.equal(n.unreadCount,1);assert.deepEqual({available:n.items[0].available,actor:n.items[0].actor,postTitle:n.items[0].postTitle,excerpt:n.items[0].excerpt},{available:false,actor:null,postTitle:null,excerpt:null});s.communityReplies[0].moderationHidden=false;s.users[1].disabledAt=at;assert.equal(communityNotifications(s,'a').items[0].available,false);assert.equal(s.communityReplies[0].body,'明确隔离测试回复正文');assert.equal(r.id,s.communityNotifications[0].replyId);
});

test('stable single notification reads are recipient-only, pure and currently redacted even outside a list page',()=>{
 const s=fixture();create(s);const n=s.communityNotifications[0],before=JSON.stringify(s);assert.equal(communityNotification(s,'a',n.id).item.available,true);assert.equal(JSON.stringify(s),before);bad(()=>communityNotification(s,'c',n.id),404);bad(()=>communityNotification(s,'disabled',n.id),403);
 s.communityReplies[0].status='withdrawn';const item=communityNotification(s,'a',n.id).item;assert.equal(item.available,false);assert.equal(item.readAt,null);assert.equal(item.actor,null);assert.equal(item.excerpt,null);assert.equal(item.postTitle,null);assert.equal(communityNotifications(s,'a').unreadCount,1);
});

test('reply and read limits charge fresh no-op keys, exact retries are free, and combined cost ceiling stays below500',()=>{
 const s=fixture(),created=Array.from({length:20},()=>create(s));bad(()=>create(s),429);for(let i=0;i<40;i++)saveCommunityReply(s,'b',created[0].id,input({expectedVersion:1}),at);bad(()=>saveCommunityReply(s,'b',created[0].id,input({expectedVersion:1}),at),429);assert.equal(saveCommunityReply(s,'b',created[0].id,created[0].body,at).replayed,true);
 const n=communityNotifications(s,'a').items[0],request={actorId:'a',requestId:key()};readCommunityNotification(s,'a',n.id,request,at);for(let i=0;i<119;i++)readCommunityNotification(s,'a',n.id,{actorId:'a',requestId:key()},at);bad(()=>readCommunityNotification(s,'a',n.id,{actorId:'a',requestId:key()},at),429);assert.equal(readCommunityNotification(s,'a',n.id,request,at).replayed,true);
 assert.equal(communityAuthoringLimits.publish+communityAuthoringLimits.postWrite+communityAuthoringLimits.upload+communityAuthoringLimits.report+communityAuthoringLimits.admin+communityAuthoringLimits.replyWrite+communityAuthoringLimits.notificationRead,330);bad(()=>checkCommunityQuota(s,'b',['unknownCost'],at),503);
});

test('reply reports snapshot only the target and minimal parent, dedupe per reply and preserve legacy post reports',()=>{
 const s=fixture(),one=create(s),two=create(s),a=report(s,one.id),b=report(s,two.id);assert.notEqual(a.id,b.id);
 const dto=adminCommunityReports(s,'operator',{},a.id).item;assert.equal(dto.targetType,'reply');assert.equal(dto.currentReply.id,one.id);assert.equal(dto.snapshot.title,undefined);assert.equal(dto.snapshot.images,undefined);assert.deepEqual(dto.snapshot.parent,{id:'parent',title:'明确隔离测试父帖'});assert.equal(dto.snapshot.parent.body,undefined);assert.doesNotMatch(JSON.stringify(dto.snapshot),/PRIVATE_CHAT/);
 const oldInput={actorId:'a',requestId:key(),postId:'parent',reason:'other',detail:'legacy'};const old=reportCommunityPost(s,'a',oldInput,at).item;delete s.communityReports.find(x=>x.id===old.id).targetType;delete s.communityReports.find(x=>x.id===old.id).replyId;
 assert.equal(reportCommunityPost(s,'a',{...oldInput,targetType:'post'},later).replayed,true);const legacy=adminCommunityReports(s,'operator',{},old.id).item;assert.equal(legacy.targetType,'post');assert.equal(legacy.currentReply,null);assert.equal(legacy.snapshot.body,'明确隔离测试父帖正文');
 bad(()=>reportCommunityPost(s,'c',{actorId:'c',requestId:key(),postId:'other-parent',targetType:'reply',replyId:one.id,reason:'other'},at),404);bad(()=>adminCommunityReportMedia(s,'operator',a.id,'any-private-image'),404);
});

test('reply moderation locks all versions without hiding parent or overwriting author dates, and restoration preserves withdrawal',()=>{
 const s=fixture(),r=create(s),reportItem=report(s,r.id);const hidden=moderate(s,reportItem,'hide');assert.equal(s.communityPosts[0].version,1);assert.equal(s.communityPosts[0].moderationHidden,undefined);assert.equal(s.communityReplies[0].version,2);assert.equal(s.communityReplies[0].updatedAt,at);assert.equal(publicCommunityDiscussion(s,'parent').replies.total,0);assert.equal(hidden.item.currentReply.moderationHidden,true);
 bad(()=>saveCommunityReply(s,'b',r.id,input({expectedVersion:2}),later),409);bad(()=>moderate(s,reportItem,'restore'),409);
 saveCommunityReply(s,'b',r.id,{actorId:'b',requestId:key(),expectedVersion:2,status:'withdrawn'},later);s.communityPosts[0].moderationHidden=true;s.communityPosts[0].version++;
 const restore=moderate(s,hidden.item,'restore');assert.equal(restore.item.currentReply.status,'withdrawn');assert.equal(s.communityPosts[0].moderationHidden,true);assert.equal(s.communityReplies[0].updatedAt,later);assert.equal(s.communityReplies[0].publishedAt,at);assert.equal(s.communityModerationEvents.at(-1).targetType,'reply');assert.equal(s.communityModerationEvents.at(-1).replyVersion,4);
 const inputAdmin={actorId:'operator',requestId:key(),expectedReportVersion:3,expectedPostVersion:2,expectedReplyVersion:4,action:'dismiss',note:''};moderateCommunityReport(s,'operator',reportItem.id,inputAdmin,later);assert.equal(moderateCommunityReport(s,'operator',reportItem.id,inputAdmin,later).replayed,true);assert.equal(s.communityModerationEvents.length,3);
 bad(()=>moderateCommunityReport(s,'unverified',reportItem.id,{...inputAdmin,actorId:'unverified',requestId:key()},later),403);
});

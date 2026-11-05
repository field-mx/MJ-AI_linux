import test from 'node:test';import assert from 'node:assert/strict';import {mkdtempSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {createPublicationStore} from '../../server/storage/publication-store.mjs';import {createComments} from '../../server/domain/comments.mjs';
function setup(t){const dir=mkdtempSync(join(tmpdir(),'mijie-comments-')),store=createPublicationStore(join(dir,'publishing.sqlite'));t.after(()=>{store.close();rmSync(dir,{recursive:true,force:true});});
 let at=Date.parse('2026-11-05T00:00:00Z');const users=['a','b','op','new'].map(id=>({id,email:id+'@example.test',name:id,createdAt:id==='new'?new Date(at).toISOString():'2026-01-01',isAdmin:id==='op',emailVerifiedAt:'2026-01-01'}));
 const contentId=store.tx(()=>store.identity('news','old','https://example.org/article').contentId);const targets=new Set([contentId]);const service=createComments({store,resolveTarget:id=>targets.has(id)?{id}:null,readUsers:()=>users,now:()=>at});
 return {store,users,contentId,targets,service,tick:ms=>at+=ms};}
test('comments are idempotent and replies survive deletion without disclosing deleted text',t=>{
 const s=setup(t),body={targetType:'content',targetId:s.contentId,text:'Original <script> text',requestId:'comment-request-1'};
 const first=s.service.create(s.users[0],body);assert.equal(s.service.create(s.users[0],body).id,first.id);assert.throws(()=>s.service.create(s.users[0],{...body,text:'changed'}),e=>e.status===409);
 const reply=s.service.create(s.users[1],{...body,text:'Reply',requestId:'comment-request-2',parentId:first.id});assert.equal(reply.parentId,first.id);
 assert.throws(()=>s.service.remove(s.users[1],first.id),e=>e.status===403);s.service.remove(s.users[0],first.id);
 const list=s.service.list(s.contentId);assert.equal(list.visibleCount,1);assert.equal(list.items[0].text,'');assert.equal(list.items[1].text,'Reply');
 s.targets.clear();assert.throws(()=>s.service.list(s.contentId),e=>e.status===404);
});
test('new accounts have stricter limits, abnormal comments remain private, and operators cannot self-moderate',t=>{
 const s=setup(t),body={targetType:'content',targetId:s.contentId,text:'First',requestId:'new-account-1'};
 s.service.create(s.users[3],body);s.tick(31000);assert.throws(()=>s.service.create(s.users[3],{...body,requestId:'new-account-2'}),e=>e.status===429&&e.retryAfterSeconds>0);
 const pending=s.service.create(s.users[0],{...body,text:'https://a.test https://b.test https://c.test https://d.test',requestId:'abnormal-comment'});assert.equal(pending.status,'pending');assert.ok(!s.service.list(s.contentId).items.some(r=>r.id===pending.id));
 const own=s.service.create(s.users[2],{...body,requestId:'operator-comment'});assert.throws(()=>s.service.moderate(s.users[2],{id:own.id,action:'hide',reason:'review',expectedRevision:1}),e=>e.status===403);
 s.service.moderate(s.users[2],{id:pending.id,action:'restore',reason:'checked source',expectedRevision:1});assert.ok(s.service.list(s.contentId).items.some(r=>r.id===pending.id));
});
test('reporting is deduplicated, hiding preserves privacy, and muting only limits new comments',t=>{
 const s=setup(t),first=s.service.create(s.users[0],{targetType:'content',targetId:s.contentId,text:'Check me',requestId:'report-comment'});
 const report=s.service.report(s.users[1],first.id,'needs review');assert.equal(s.service.report(s.users[1],first.id,'duplicate').id,report.id);assert.equal(s.store.list('report').length,1);
 s.service.moderate(s.users[2],{id:first.id,action:'mute',hours:1,reason:'repeated spam',expectedRevision:1});assert.throws(()=>s.service.create(s.users[0],{targetType:'content',targetId:s.contentId,text:'new',requestId:'after-mute'}),e=>e.status===403);
 assert.equal(s.service.remove(s.users[0],first.id).status,'deleted');assert.equal(s.store.list('report')[0].status,'resolved');
 const deleted=s.store.comment(first.id);for(const action of ['hide','restore'])assert.throws(()=>s.service.moderate(s.users[2],{id:first.id,action,reason:'cannot revive',expectedRevision:deleted.revision}),e=>e.status===409);
});
test('comments persist across closing and reopening SQLite',t=>{
 const dir=mkdtempSync(join(tmpdir(),'mijie-comment-reopen-')),path=join(dir,'publishing.sqlite');let store=createPublicationStore(path);t.after(()=>{store.close();rmSync(dir,{recursive:true,force:true});});
 const user={id:'member',email:'member@example.test',name:'Member',createdAt:'2026-01-01'};const contentId=store.tx(()=>store.identity('news','stable','https://example.org/stable').contentId);
 let service=createComments({store,resolveTarget:id=>id===contentId?{id}:null,readUsers:()=>[user]});const row=service.create(user,{targetType:'content',targetId:contentId,text:'Durable comment',requestId:'durable-comment'});store.close();
 store=createPublicationStore(path);service=createComments({store,resolveTarget:id=>id===contentId?{id}:null,readUsers:()=>[user]});assert.equal(service.list(contentId).items[0].id,row.id);assert.equal(service.list(contentId).items[0].text,'Durable comment');
});

test('a reviewed pending reply creates one notification and preserves its read state on later restoration',t=>{
 const s=setup(t),body={targetType:'content',targetId:s.contentId,requestId:'pending-parent-first',text:'Original question'};
 const parent=s.service.create(s.users[0],body);const reply=s.service.create(s.users[1],{...body,requestId:'pending-reply-test',parentId:parent.id,text:'https://a.test https://b.test https://c.test https://d.test'});
 assert.equal(reply.status,'pending');assert.equal(s.store.list('notification').length,0);
 s.service.moderate(s.users[2],{id:reply.id,action:'restore',reason:'Checked public references',expectedRevision:1});let [n]=s.store.list('notification');assert.equal(n.userId,'a');s.store.put('notification',n.id,{...n,read:true});
 s.service.moderate(s.users[2],{id:reply.id,action:'hide',reason:'Recheck needed',expectedRevision:2});s.service.moderate(s.users[2],{id:reply.id,action:'restore',reason:'Recheck complete',expectedRevision:3});assert.equal(s.store.list('notification').length,1);assert.equal(s.store.get('notification',n.id).read,true);
});

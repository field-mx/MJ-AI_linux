import test from 'node:test';import assert from 'node:assert/strict';
import {createCommunityDraftStore,newCommunityDraft,prepareCommunityPublication,draftFromOwnedPost,canFinalizeCommunityPublication} from '../../src/modules/community-drafts.js';
import {validateOwnedCommunityPost,validateOwnedCommunityList,validateCommunityReportList} from '../../src/modules/community-authoring-data.js';
import {renderPostEditor,renderMyPosts} from '../../src/pages/community-authoring.js';
import {prepareCommunityImage} from '../../src/modules/community-images.js';
import {parseRoute,isPublic} from '../../src/modules/router.js';import {sectionFor} from '../../src/modules/section-navigation.js';
const postId='sample-post-0000000001',owner='author-a';
const item=(patch={})=>({id:postId,authorId:owner,title:'Published title',body:'Published body',topic:'practice',imageIds:[],images:[],status:'published',visibility:'public',version:2,createdAt:'2026-11-01T00:00:00Z',publishedAt:'2026-11-02T00:00:00Z',updatedAt:'2026-11-02T00:00:00Z',moderationHidden:false,moderationNote:null,canPublish:true,isPublic:true,...patch});
function storage(){const disk=new Map();let fail=false;const read=(key,fallback)=>disk.has(key)?structuredClone(disk.get(key)):fallback,write=(key,value)=>{if(fail)return false;disk.set(key,structuredClone(value));return true;};return{disk,read,write,set failed(v){fail=v;},store:()=>createCommunityDraftStore({read,write})};}
test('owned drafts survive a successful reload and remain isolated across account changes',()=>{
 const backend=storage(),s=backend.store(),draft={...newCommunityDraft(owner,postId),title:'PRIVATE_A',body:'Unpublished private writing'};assert.equal(s.save(owner,draft).persisted,true);
 assert.equal(s.get('author-b',postId),null);assert.deepEqual(s.list('author-b'),[]);assert.equal(backend.store().get(owner,postId).title,'PRIVATE_A');assert.throws(()=>s.save('author-b',draft),/账号/);assert.equal(s.get(owner,postId).body,draft.body);
});
test('storage denial retains the newest whole draft in page memory instead of restoring an older disk copy',()=>{
 const backend=storage(),s=backend.store(),draft=newCommunityDraft(owner,postId);s.save(owner,{...draft,title:'Older disk',body:'Older text'});backend.failed=true;
 assert.equal(s.save(owner,{...draft,title:'Latest memory',body:'New private text'}).persisted,false);assert.equal(s.failed(owner),true);assert.equal(s.get(owner,postId).body,'New private text');assert.equal(backend.store().get(owner,postId).body,'Older text');
 backend.failed=false;assert.equal(s.save(owner,s.get(owner,postId)).persisted,true);assert.equal(s.failed(owner),false);assert.equal(backend.store().get(owner,postId).title,'Latest memory');
});
test('the local draft cap never silently deletes an older draft and explicit deletion affects only that owner',()=>{
 const backend=storage(),s=backend.store();for(let n=0;n<20;n++)s.save(owner,newCommunityDraft(owner,'draft-'+String(n).padStart(18,'0')));
 assert.throws(()=>s.save(owner,newCommunityDraft(owner,'draft-extra-000000001')),/20份/);assert.equal(s.list(owner).length,20);s.save('author-b',newCommunityDraft('author-b',postId));s.remove(owner,'draft-000000000000000000');assert.equal(s.list(owner).length,19);assert.equal(s.list('author-b').length,1);
});
test('publication uses a fixed post identity and stable exact-retry key, while edited content or base version gets a distinct key',()=>{
 const draft={...newCommunityDraft(owner,postId),title:'  A title  ',body:'\nPrivate working copy\n'};const first=prepareCommunityPublication(draft);assert.equal(first.payload.title,'A title');assert.equal(first.payload.body,'Private working copy');
 const saved={...draft,requestId:first.payload.requestId,requestFingerprint:first.fingerprint};assert.equal(prepareCommunityPublication(saved).payload.requestId,first.payload.requestId);assert.notEqual(prepareCommunityPublication({...saved,body:'New text'}).payload.requestId,first.payload.requestId);assert.notEqual(prepareCommunityPublication({...saved,baseVersion:2}).payload.requestId,first.payload.requestId);assert.equal(saved.id,postId);
 const withdraw=prepareCommunityPublication({...saved,baseVersion:2},'withdrawn').payload;assert.equal(withdraw.title,undefined);assert.equal(withdraw.body,undefined);assert.equal(withdraw.actorId,owner);
});
test('a publication acknowledgement cannot clear a new image job whose private upload acknowledgement has not arrived',()=>{
 const sent={...newCommunityDraft(owner,postId),title:'Published title',body:'Published body',topic:'practice'},published=item({version:1});assert.equal(canFinalizeCommunityPublication(sent,structuredClone(sent),published),true);
 assert.equal(canFinalizeCommunityPublication(sent,structuredClone(sent),published,{uploading:true,uploadSequence:1,sentUploadSequence:0}),false);
 assert.equal(canFinalizeCommunityPublication(sent,structuredClone(sent),published,{uploading:false,uploadSequence:1,sentUploadSequence:0}),false);
 assert.equal(canFinalizeCommunityPublication(sent,{...sent,body:'New writing after submit'},published),false);assert.equal(canFinalizeCommunityPublication(sent,{...sent,ownerId:'author-b'},published),false);assert.equal(canFinalizeCommunityPublication(sent,sent,{...published,isPublic:false}),false);
});
test('opening a published post does not create a phantom local draft, while an existing conflicting draft is preserved and escaped',async()=>{
 const backend=storage(),s=backend.store(),c={user:{id:owner},communityDrafts:s,get:async()=>({item:item()})};const html=await renderPostEditor({id:postId},c);assert.equal(s.list(owner).length,0);assert.match(html,/点击发布后/);assert.doesNotMatch(html,/name="confirmPublic" checked/);
 s.save(owner,{...draftFromOwnedPost(item({version:1}),owner),title:'<script>private()</script>',body:'Unpublished private revision'});const conflict=await renderPostEditor({id:postId},c);assert.match(conflict,/远端状态已有变化/);assert.match(conflict,/&lt;script&gt;/);assert.doesNotMatch(conflict,/<script>/);assert.equal(c.communityWriter.draft.body,'Unpublished private revision');assert.equal(c.communityWriter.draft.baseVersion,1);
});
test('a different account never restores another writer draft and malformed private reads do not claim an empty service',async()=>{
 const backend=storage(),s=backend.store();s.save(owner,{...newCommunityDraft(owner,postId),title:'PRIVATE_A',body:'Private draft A'});
 const other=await renderPostEditor({id:postId},{user:{id:'author-b'},communityDrafts:s,get:async()=>{throw Object.assign(Error('PRIVATE_BACKEND_PATH'),{status:404});}});assert.doesNotMatch(other,/PRIVATE_A|Private draft A|PRIVATE_BACKEND_PATH/);
 assert.doesNotMatch(other,/id="community-editor"/);assert.match(other,/不属于当前账号/);
 const fresh=await renderPostEditor({id:'fresh-record-00000001',new:'1'},{user:{id:'author-b'},communityDrafts:s,get:async()=>{throw Object.assign(Error('not found'),{status:404});}});assert.match(fresh,/id="community-editor"/);assert.equal(s.get('author-b','fresh-record-00000001').body,'');
 const forbidden=await renderPostEditor({id:postId},{user:{id:'author-b'},communityDrafts:s,get:async()=>{throw Object.assign(Error('private transport'),{status:403});}});assert.match(forbidden,/记录不属于此账号/);assert.doesNotMatch(forbidden,/当前账号不能使用社区写作|private transport|PRIVATE_A/);
 const failure=await renderMyPosts({}, {user:{id:owner},communityDrafts:s,get:async()=>({items:[{}],total:1,page:1,pageSize:20})});assert.match(failure,/暂时无法读取服务端状态/);assert.doesNotMatch(failure,/服务端共有/);assert.match(failure,/PRIVATE_A/);
});
test('private DTO checks refuse wrong owners, invalid totals and unconfirmed admin payloads',()=>{
 assert.throws(()=>validateOwnedCommunityPost(item(),{ownerId:'another-account'}));assert.throws(()=>validateOwnedCommunityPost(item({images:[{id:'image-a',url:'https://external.test/private'}]}),{ownerId:owner}));assert.throws(()=>validateOwnedCommunityList({items:[item()],total:0,page:1,pageSize:20},owner));assert.throws(()=>validateCommunityReportList({items:[{id:'bad'}],total:1,page:1,pageSize:20}));assert.doesNotThrow(()=>validateOwnedCommunityList({items:[],total:0,page:1,pageSize:20},owner));
});
test('write and management routes use existing login protection and unsupported images are refused before decoding',async()=>{
 for(const view of ['post-edit','my-posts','community-report','community-admin']){const route=parseRoute('?view='+view);assert.equal(route.view,view);assert.equal(isPublic(route),false);assert.equal(sectionFor(route),'community');}
 await assert.rejects(()=>prepareCommunityImage({type:'image/svg+xml',size:100}),/JPEG、PNG 或 WebP/);await assert.rejects(()=>prepareCommunityImage({type:'image/png',size:16*1024*1024}),/15MB/);
});

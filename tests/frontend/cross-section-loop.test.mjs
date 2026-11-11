import test from 'node:test';import assert from 'node:assert/strict';
import {isPostReferences,validatePublicReference,readPublicReferences,renderReferenceItems} from '../../src/modules/public-references.js';
import {createCommunitySelectionStore,prepareCommunityQuestion,renderCommunitySelectionBanner} from '../../src/modules/community-context.js';
import {createCommunityDraftStore,newCommunityDraft,prepareCommunityPublication,canFinalizeCommunityPublication} from '../../src/modules/community-drafts.js';
import {normalizeJourneyContext,mergeJourneyContext,mergeJourneyContextPreservingNotes} from '../../src/modules/journey-context.js';
import {createDraftFromContext,draftSourceReferences,removeDraftSource} from '../../src/modules/task-drafts.js';
import {readDraftReferences} from '../../src/modules/task-source-references.js';
import {rankingVersion,rankingHasChanged} from '../../src/modules/ranking-version.js';
const owner='owner-a',postId='post-00000000000001',ref={kind:'application',id:'app-software'},item={...ref,title:'Public application',route:{view:'industry',id:'software',applicationId:ref.id},archived:false,closed:false};
function stores(){const disk=new Map();let fail=false;const read=(k,f)=>structuredClone(disk.get(k)??f),write=(k,v)=>{if(fail)return false;disk.set(k,structuredClone(v));return true;};return{drafts:createCommunityDraftStore({read,write}),selections:createCommunitySelectionStore({read,write}),disk,set failed(v){fail=v;},read,write};}
test('public reference DTOs allow only canonical internal destinations and never carry arbitrary body or URL fields',()=>{
 assert.deepEqual(validatePublicReference({...item,body:'PRIVATE_BODY',url:'https://evil.test'},ref),item);assert.ok(!JSON.stringify(validatePublicReference({...item,goal:'PRIVATE_GOAL'},ref)).includes('PRIVATE'));
 for(const changed of [{route:{view:'rooms',id:'private'}},{route:{...item.route,returnTo:'https://evil.test'}},{id:'wrong'},{route:{...item.route,applicationId:'other'}},{closed:'yes'}])assert.throws(()=>validatePublicReference({...item,...changed},ref));
 for(const length of [500,501,2000])assert.equal(validatePublicReference({...item,title:'x'.repeat(length)},ref).title.length,length);assert.throws(()=>validatePublicReference({...item,title:'x'.repeat(2001)},ref));
 assert.equal(isPostReferences([ref,{kind:'task',id:'public-task'}]),true);for(const refs of [[{kind:'room',id:'private'}],[{...ref,url:'https://evil.test'}],[ref,ref],[{kind:'article',id:'https://evil.test'}]])assert.equal(isPostReferences(refs),false);
});
test('temporary reference failure retains reliable names, confirmed withdrawal redacts them and recovery uses current titles',async()=>{
 const before=await readPublicReferences([ref],async()=>({item}));let mode=503;const get=async()=>{if(mode)throw Object.assign(Error('PRIVATE_SERVER_PATH'),{status:mode});return {item:{...item,title:'Current public name'}};};
 const failed=await readPublicReferences([ref],get,before);assert.equal(failed[0].status,'read_error');assert.equal(failed[0].title,item.title);assert.match(renderReferenceItems(failed),/本次读取失败，尚未重新核验/);assert.doesNotMatch(renderReferenceItems(failed),/PRIVATE_SERVER_PATH/);
 mode=404;const gone=await readPublicReferences([ref],get,failed);assert.equal(gone[0].title,undefined);assert.doesNotMatch(renderReferenceItems(gone),/Public application|href=/);mode=0;assert.equal((await readPublicReferences([ref],get,gone))[0].title,'Current public name');
 assert.equal((await readPublicReferences([ref],async()=>({item:{...item,id:'wrong'}})))[0].status,'read_error');await assert.rejects(readPublicReferences([ref],async()=>{throw Object.assign(Error('cancel'),{name:'AbortError'});}),/cancel/);
});
test('source selection adds to the explicitly selected own draft without overwriting writing or borrowing another owner',()=>{
 const s=stores(),draft={...newCommunityDraft(owner,postId),title:'My question',body:'My handwritten text',images:[{id:'own-image'}]};s.drafts.save(owner,draft);s.selections.set(owner,postId);
 const c={user:{id:owner},communityDrafts:s.drafts,communitySelections:s.selections,route:{view:'info'}};const result=prepareCommunityQuestion(c,{references:[ref]});assert.equal(result.draft.id,postId);assert.equal(result.draft.body,draft.body);assert.deepEqual(result.draft.images,draft.images);assert.deepEqual(result.draft.references,[ref]);assert.equal(result.usedExisting,true);
 assert.match(renderCommunitySelectionBanner(c),/My question/);c.user={id:'owner-b'};assert.doesNotMatch(renderCommunitySelectionBanner(c),/My question/);const other=prepareCommunityQuestion(c,{references:[ref]});assert.notEqual(other.draft.id,postId);assert.equal(other.draft.body,'');assert.equal(s.drafts.get(owner,postId).body,draft.body);
});
test('a denied selection write or cancel does not restore stale disk intent within the current page',()=>{
 const s=stores();s.selections.set(owner,postId);s.failed=true;assert.equal(s.selections.set(owner,'new-post-000000001'),false);assert.equal(s.selections.get(owner).postId,'new-post-000000001');assert.equal(s.selections.failed(owner),true);assert.equal(s.selections.clear(owner),false);assert.equal(s.selections.get(owner),null);assert.equal(newCommunityDraft('owner-b').body,'');
});
test('the explicit guide action copies only the visible goal to a new private question and never silently evicts references',()=>{
 const s=stores(),c={user:{id:owner},communityDrafts:s.drafts,communitySelections:s.selections},original={...newCommunityDraft(owner,postId),body:'Existing private question'};s.drafts.save(owner,original);s.selections.set(owner,postId);
 const next=prepareCommunityQuestion(c,{goal:'Explicit goal',references:[],forceNew:true,budgetNote:'PRIVATE_BUDGET',deliverables:['PRIVATE_DELIVERY']});assert.notEqual(next.draft.id,postId);assert.equal(next.draft.body,'Explicit goal');assert.doesNotMatch(JSON.stringify(next.draft),/PRIVATE_BUDGET|PRIVATE_DELIVERY/);assert.equal(s.drafts.get(owner,postId).body,original.body);
 const eight=Array.from({length:8},(_,i)=>({kind:'model',id:'model-'+i}));s.drafts.save(owner,{...original,references:eight});assert.throws(()=>prepareCommunityQuestion(c,{references:[ref]}),/8份/);assert.deepEqual(s.drafts.get(owner,postId).references,eight);
});
test('legacy publication keys keep omitted references while explicit sources affect retry keys and late-ACK finalization',()=>{
 const legacy={...newCommunityDraft(owner,postId),title:'A question',body:'A body'};delete legacy.references;const first=prepareCommunityPublication(legacy);assert.equal(Object.hasOwn(first.payload,'references'),false);const saved={...legacy,requestId:first.payload.requestId,requestFingerprint:first.fingerprint};assert.equal(prepareCommunityPublication(saved).payload.requestId,first.payload.requestId);
 const changed={...saved,references:[ref]};assert.notEqual(prepareCommunityPublication(changed).payload.requestId,first.payload.requestId);assert.notEqual(prepareCommunityPublication({...saved,references:[]}).payload.requestId,first.payload.requestId);
 const published={id:postId,authorId:owner,title:legacy.title,body:legacy.body,topic:legacy.topic,imageIds:[],references:[],isPublic:true};assert.equal(canFinalizeCommunityPublication(legacy,saved,published),true);assert.equal(canFinalizeCommunityPublication(legacy,changed,published),false);assert.equal(canFinalizeCommunityPublication(changed,changed,{...published,references:[]}),false);
});
test('optional post IDs join task context and can be removed without changing legacy bytes or private notes',async()=>{
 const empty=normalizeJourneyContext({});assert.equal(Object.hasOwn(empty,'postIds'),false);assert.equal(JSON.stringify(empty),'{"version":2,"articleIds":[],"applicationId":null,"industryId":null,"modelIds":[],"goal":"","deliverables":[],"constraints":{"access":null,"capability":[],"budgetNote":""},"preferredExpertId":null}');
 const joined=mergeJourneyContext({postIds:['post-a'],goal:'PRIVATE_NOTE'},{postIds:['post-a','post-b']});assert.deepEqual(joined.postIds,['post-a','post-b']);
 const draft=createDraftFromContext({journeyContext:joined,existingDraft:{title:'Manual task title',description:'Manual task body'}});assert.deepEqual(draftSourceReferences(draft).filter(r=>r.kind==='post'),[{kind:'post',id:'post-a'},{kind:'post',id:'post-b'}]);const removed=removeDraftSource(draft,'post','post-a');assert.deepEqual(removed.journeyContext.postIds,['post-b']);assert.equal(removed.description,'Manual task body');assert.equal(removed.journeyContext.goal,'PRIVATE_NOTE');
 const refs=await readDraftReferences({journeyContext:{postIds:['post-a']}},{get:async(path,query)=>{assert.equal(path,'/api/public/references');assert.deepEqual(query,{kind:'post',id:'post-a'});return {item:{kind:'post',id:'post-a',title:'Public discussion',route:{view:'post',id:'post-a'},archived:false,closed:false}};}});assert.equal(refs[0].title,'Public discussion');assert.equal(refs[0].route.view,'post');assert.doesNotMatch(JSON.stringify(refs),/PRIVATE_NOTE/);
});
test('source navigation preserves private goal and delivery while adding actual selected public IDs',()=>{
 const own={goal:'PRIVATE_OWN_GOAL',deliverables:['PRIVATE_OWN_DELIVERY'],constraints:{budgetNote:'PRIVATE_OWN_BUDGET'},articleIds:['old']};const merged=mergeJourneyContextPreservingNotes(own,{goal:'A source headline',deliverables:['Suggested delivery'],constraints:{budgetNote:'Suggested budget'},articleIds:['new']});assert.equal(merged.goal,own.goal);assert.deepEqual(merged.deliverables,own.deliverables);assert.equal(merged.constraints.budgetNote,own.constraints.budgetNote);assert.deepEqual(merged.articleIds,['old','new']);assert.equal(mergeJourneyContextPreservingNotes({}, {goal:'First source idea'}).goal,'First source idea');
});
test('ranking change uses its semantic domain, supports old numeric APIs and refuses malformed modern status',()=>{
 const a='a'.repeat(64),b='b'.repeat(64);assert.equal(rankingVersion({rankingRevision:a,revision:7}),a);assert.equal(rankingVersion({revision:7}),7);assert.equal(rankingHasChanged({rankingRevision:a,revision:99},a,a),false);assert.equal(rankingHasChanged({rankingRevision:b,revision:99},a,a),true);assert.equal(rankingHasChanged({revision:8},7,7),true);assert.equal(rankingVersion({rankingRevision:'broken',revision:99}),null);assert.equal(rankingHasChanged({},a,a),false);
});

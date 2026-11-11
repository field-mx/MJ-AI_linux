import test from 'node:test';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';
import {normalizePostReferences,normalizePublicReference} from '../../server/domain/public-reference-types.mjs';
import {resolvePublicReference} from '../../server/domain/public-references.mjs';
import {saveCommunityPost,ownCommunityPosts} from '../../server/domain/community-authoring.mjs';
import {publicCommunityPost} from '../../server/domain/community.mjs';
import {normalizeJourneyContext,validateJourneyContextRefs,validateTaskSourceContextRefs,publicJourneyRefs} from '../../server/domain/journey-context.mjs';
import {emptyContent} from '../../server/storage/content-store.mjs';
const at='2026-11-11T00:00:00.000Z';let counter=0;const key=()=>`fixture_${String(++counter).padStart(20,'0')}`;
const store=()=>({users:[{id:'writer',name:'Explicit fixture author',email:'PRIVATE_EMAIL'}],demands:[{id:'task',buyerId:'writer',title:'Public task',description:'NOT_IN_REFERENCE',status:'matching'}],providerPublicProfiles:[]});
const content=()=>({...emptyContent(),news:[{id:'article',displayTitle:'Current article',canonicalUrl:'https://example.test/article',sourceId:'fixture',publishedAt:at,summary:'NOT_IN_REFERENCE'}],models:[{id:'model',displayName:'Current model',active:false}],applications:[{id:'app',industryId:'commerce',title:'Current app',published:true}],industries:[{id:'commerce',name:'Commerce'}]});
const input=(patch={})=>({actorId:'writer',requestId:key(),expectedVersion:0,title:'Isolated test post',body:'Explicit fixture body',topic:'question',imageIds:[],status:'published',...patch});
const bad=(fn,status)=>assert.throws(fn,e=>e.status===status);
function setup(){const s=store(),c=content(),options={readStore:()=>s,readContent:()=>c,now:Date.parse(at)};return{s,c,options,resolveReference:ref=>resolvePublicReference(ref,options)};}

test('reference structure permits only bounded explicit identifiers and rejects client snapshots/private types',()=>{
 assert.deepEqual(normalizePostReferences([]),[]);assert.deepEqual(normalizePostReferences([{kind:'article',id:'article'}]),[{kind:'article',id:'article'}]);
 for(const value of [null,{},[{kind:'room',id:'x'}],[{kind:'post',id:'x'}],[{kind:'article',id:'https://evil.test'}],[{kind:'article',id:'article',title:'Spoofed title'}],Array.from({length:9},(_,i)=>({kind:'article',id:'a'+i})),[{kind:'task',id:'t'},{kind:'task',id:'t'}]])bad(()=>normalizePostReferences(value),400);
 assert.equal(normalizePublicReference({kind:'post',id:'p'},{allowPost:true}).kind,'post');
});
test('current resolver is minimal, lazy by domain, preserves archive/closed history and hides explicit private owners/tasks',()=>{
 const {s,c,options}=setup();for(const [kind,id,title] of [['article','article','Current article'],['model','model','Current model'],['application','app','Current app'],['industry','commerce','Commerce'],['task','task','Public task']]){const dto=resolvePublicReference({kind,id},options);assert.equal(dto.title,title);assert.doesNotMatch(JSON.stringify(dto),/NOT_IN_REFERENCE|PRIVATE_EMAIL|canonicalUrl|summary|description/);}
 assert.equal(resolvePublicReference({kind:'model',id:'model'},options).archived,true);s.demands[0].status='closed';assert.equal(resolvePublicReference({kind:'task',id:'task'},options).closed,true);
 assert.equal(resolvePublicReference({kind:'article',id:'article'},{...options,readStore:()=>{throw Error('unrelated private failure');}}).title,'Current article');
 assert.equal(resolvePublicReference({kind:'task',id:'task'},{...options,readContent:()=>{throw Error('unrelated content failure');}}).closed,true);
 for(const patch of [{visibility:'private'},{status:'draft'},{status:'withdrawn'},{published:false}]){const base={...s.demands[0]};Object.assign(s.demands[0],patch);bad(()=>resolvePublicReference({kind:'task',id:'task'},options),404);s.demands[0]=base;}
 for(const patch of [{isDemo:true},{disabledAt:at}]){Object.assign(s.users[0],patch);bad(()=>resolvePublicReference({kind:'task',id:'task'},options),404);delete s.users[0].isDemo;delete s.users[0].disabledAt;}
 for(const date of ['2099-01-01T00:00:00Z','2026-02-30T00:00:00Z','invalid']){c.news[0].publishedAt=date;bad(()=>resolvePublicReference({kind:'article',id:'article'},options),404);}c.news[0].publishedAt=null;assert.equal(resolvePublicReference({kind:'article',id:'article'},options).title,'Current article');
 c.applications[0].visibility='private';bad(()=>resolvePublicReference({kind:'application',id:'app'},options),404);
 c.readError='PRIVATE_INTERNAL_PATH';bad(()=>resolvePublicReference({kind:'article',id:'article'},options),503);
});
test('post refs are identifiers only; ordinary projection does not require catalog and author profile is current voluntary opt-in',()=>{
 const {s,options,resolveReference}=setup(),id=key();saveCommunityPost(s,'writer',id,input({references:[{kind:'article',id:'article'}]}),at,{resolveReference});
 let dto=publicCommunityPost(s,id).item;assert.deepEqual(dto.references,[{kind:'article',id:'article'}]);assert.equal(dto.author.publicProfile,undefined);
 s.providerPublicProfiles=[{id:'provider_fixture',ownerId:'writer',published:true,displayName:'Voluntary profile'}];dto=publicCommunityPost(s,id).item;assert.deepEqual(dto.author.publicProfile,{id:'provider_fixture',displayName:'Voluntary profile'});assert.equal(dto.author.ownerId,undefined);
 s.providerPublicProfiles[0].published=false;assert.equal(publicCommunityPost(s,id).item.author.publicProfile,undefined);
 s.providerPublicProfiles=[null,{id:'bad',ownerId:'writer',published:true}];assert.equal(publicCommunityPost(s,id).item.author.publicProfile,undefined);assert.equal(publicCommunityPost(s,id).item.body,'Explicit fixture body');
 options.readContent=()=>{throw Error('catalog down');};assert.equal(publicCommunityPost(s,id).item.body,'Explicit fixture body');bad(()=>resolvePublicReference({kind:'article',id:'article'},options),503);
 assert.equal(resolvePublicReference({kind:'post',id},options).title,'Isolated test post');s.communityPosts[0].status='withdrawn';bad(()=>resolvePublicReference({kind:'post',id},options),404);
});
test('post publication fingerprints preserve legacy bytes, presence distinguishes clear, and old precise retry precedes current refs',()=>{
 const {s,c,resolveReference}=setup(),id=key(),body=input(),original=saveCommunityPost(s,'writer',id,body,at);
 const expected=createHash('sha256').update(JSON.stringify({actorId:'writer',action:'post',postId:id,expectedVersion:0,status:'published',title:body.title,body:body.body,topic:body.topic,imageIds:[]})).digest('hex');assert.equal(s.communityOperations[0].fingerprint,expected);assert.deepEqual(original.item.references,[]);
 const withRefs=input({expectedVersion:1,references:[{kind:'article',id:'article'}]});saveCommunityPost(s,'writer',id,withRefs,at,{resolveReference});c.news[0].published=false;
 assert.equal(saveCommunityPost(s,'writer',id,withRefs,at,{resolveReference}).replayed,true);
 bad(()=>saveCommunityPost(s,'writer',id,input({expectedVersion:2}),at,{resolveReference}),409);
 const cleared=saveCommunityPost(s,'writer',id,input({expectedVersion:2,references:[]}),at,{resolveReference});assert.deepEqual(cleared.item.references,[]);assert.equal(cleared.item.version,3);
 bad(()=>saveCommunityPost(s,'writer',id,{...withRefs,references:[]},at,{resolveReference}),409);
 const id2=key();bad(()=>saveCommunityPost(s,'writer',id2,input({references:[{kind:'model',id:'model'}]}),at),503);
 c.news[0].published=true;saveCommunityPost(s,'writer',id,input({expectedVersion:3,references:[{kind:'article',id:'article'}]}),at,{resolveReference});
 const edited=saveCommunityPost(s,'writer',id,input({expectedVersion:4,title:'Updated author text'}),at,{resolveReference});assert.equal(edited.item.references.length,1);
 c.news[0].published=false;assert.equal(saveCommunityPost(s,'writer',id,{actorId:'writer',requestId:key(),expectedVersion:5,status:'withdrawn'},at).item.status,'withdrawn');assert.equal(ownCommunityPosts(s,'writer').items[0].references.length,1);
});
test('journey postIds are optional suffix only, privacy stays cropped, future sources and unavailable voluntary profiles reject',()=>{
 const {s,c,resolveReference}=setup();const legacy=normalizeJourneyContext({goal:'PRIVATE_GOAL'});assert.deepEqual(Object.keys(legacy),['version','articleIds','modelIds','industryId','applicationId','preferredExpertId','goal','deliverables','constraints']);assert.equal('postIds' in legacy,false);
 const id=key();saveCommunityPost(s,'writer',id,input(),at,{resolveReference});const next=normalizeJourneyContext({...legacy,postIds:[id]});assert.equal(Object.keys(next).at(-1),'postIds');assert.deepEqual(publicJourneyRefs(next).postIds,[id]);assert.doesNotMatch(JSON.stringify(publicJourneyRefs(next)),/PRIVATE_GOAL|preferredExpertId|constraints/);validateJourneyContextRefs(next,c,s);
 s.communityPosts[0].moderationHidden=true;bad(()=>validateJourneyContextRefs(next,c,s),409);
 c.news[0].publishedAt='2099-01-01T00:00:00Z';bad(()=>validateJourneyContextRefs(normalizeJourneyContext({articleIds:['article']}),c,s),409);bad(()=>validateTaskSourceContextRefs({articleId:'article',modelIds:[]},c),409);
 s.providerPublicProfiles=[{id:'provider',ownerId:'writer',published:true,displayName:'Fixture'}];const preferred=normalizeJourneyContext({preferredExpertId:'provider'});validateJourneyContextRefs(preferred,c,s);s.users[0].disabledAt=at;bad(()=>validateJourneyContextRefs(preferred,c,s),409);
});

import test from 'node:test';import assert from 'node:assert/strict';import {startTestServer} from '../helpers/test-server.mjs';import {businessFixture,login} from '../helpers/publication-fixtures.mjs';
const casePatch={title:'Authorized practice',problem:'A documented real project question',approach:'Documented work and applicable conditions',outcome:'Editable output with limitations; no invented performance claim',providerProfileId:'provider-one',evidenceUrls:['https://example.org/project-evidence'],consentBasis:'Written authorization for this project',applicationDirections:['development']};
function fixture(){const b=businessFixture();b.providerPublicProfiles=[{id:'provider-one',ownerId:'member',displayName:'Provider',published:true}];b.demands=[{id:'real-task',buyerId:'other',title:'Build a website',description:'Public task',budget:100,deadline:'一周内',category:'project',status:'matching',industryId:'software',tags:[],createdAt:'2026-01-01'},{id:'demo-task',buyerId:'publisher_demo',title:'Build a website',status:'matching',budget:100,tags:[]}];return b;}
test('authorized cases require independent review, retain public snapshots and respect consent revocation',async t=>{
 const s=await startTestServer({businessFixture:fixture()});t.after(s.stop);const author=await login(s),reviewer=await login(s,'reviewer'),member=await login(s,'other');
 const send=(path,headers,body,method='POST')=>fetch(s.baseUrl+path,{method,headers,body:JSON.stringify(body)});
 let row=(await (await send('/api/admin/public-cases',author,{expectedRevision:0,patch:casePatch},'PUT')).json()).item;assert.ok(row.id);const path='/api/admin/public-cases/'+row.id;
 const act=async(action,headers,extra={})=>{const r=await send(path+'/'+action,headers,{expectedRevision:row.revision,...extra});assert.equal(r.status,200,await r.clone().text());row=(await r.json()).item;};
 await act('submit',author);assert.equal((await send(path+'/approve',author,{expectedRevision:row.revision})).status,403);await act('approve',reviewer);await act('publish',reviewer);
 const first=(await (await fetch(s.baseUrl+'/api/public/cases/'+row.id)).json()).item;assert.ok(first.contentId);assert.ok(!JSON.stringify(first).includes('consentBasis'));
 assert.equal((await send('/api/comments',member,{targetType:'content',targetId:first.contentId,text:'Public case discussion',requestId:'case-d-discussion'})).status,200);
 row=(await (await send(path,author,{expectedRevision:row.revision,patch:{outcome:'PRIVATE changed working outcome'}},'PUT')).json()).item;
 assert.equal((await (await fetch(s.baseUrl+'/api/public/cases/'+row.id)).json()).item.outcome,casePatch.outcome);
 await act('revoke-consent',author,{reason:'The authorization owner explicitly revoked public permission.'});assert.equal((await fetch(s.baseUrl+'/api/public/cases/'+row.id)).status,404);assert.equal((await fetch(s.baseUrl+'/api/public/comments?targetType=content&targetId='+first.contentId)).status,404);
 row=(await (await send(path,author,{expectedRevision:row.revision,patch:{}},'PUT')).json()).item;assert.equal((await send(path+'/submit',author,{expectedRevision:row.revision})).status,409);
 row=(await (await send(path,author,{expectedRevision:row.revision,patch:{consentBasis:'New signed permission after prior revocation',renewConsent:true}},'PUT')).json()).item;
 await act('submit',author);await act('approve',reviewer);await act('publish',reviewer);assert.equal((await (await fetch(s.baseUrl+'/api/public/cases/'+row.id)).json()).item.contentId,first.contentId);
});
test('tutorial structure and explicit bidirectional links expose only current real public resources',async t=>{
 const s=await startTestServer({businessFixture:fixture()});t.after(s.stop);const author=await login(s),reviewer=await login(s,'reviewer'),buyer=await login(s,'other');
 const send=(path,headers,body,method='POST')=>fetch(s.baseUrl+path,{method,headers,body:JSON.stringify(body)});
 const patch={displayTitle:'A research tutorial',summary:'An isolated tutorial description with sufficient factual detail.',authorName:'Editor',rightsNote:'Original documented tutorial materials',contentType:'tutorial',applicationDirections:['research'],topic:null,task:'Organize public sources',inputExample:'Public input example',outputExample:'Editable output example',stepsText:'Read sources\nCheck output',conditions:'Public material and manual review',effectEvidence:'No independently measured performance claim',relatedTaskIds:['real-task'],aiAssisted:true};
 let row=(await (await send('/api/admin/news-localizations',author,{kind:'news',expectedRevision:0,patch},'PUT')).json()).item;
 for(const [action,headers] of [['submit',author],['approve',reviewer],['publish',reviewer]]){const r=await send('/api/admin/news-localizations/'+row.id+'/'+action,headers,{expectedRevision:row.revision});assert.equal(r.status,200);row=(await r.json()).item;}
 const publicItem=(await (await fetch(s.baseUrl+'/api/public/news/'+row.legacyId)).json()).item;assert.equal(publicItem.inputExample,patch.inputExample);assert.equal(publicItem.relatedTaskIds,undefined);
 let related=await (await fetch(s.baseUrl+'/api/public/related?contentId='+row.id)).json();assert.deepEqual(related.tasks.map(t=>t.id),['real-task']);assert.ok(!JSON.stringify(related).includes('demo-task'));
 const reverse=await (await fetch(s.baseUrl+'/api/public/related?taskId=real-task')).json();assert.ok(reverse.articles.some(a=>a.id===row.legacyId));
 assert.equal((await fetch(s.baseUrl+'/api/public/related?contentId='+row.id+'&direction=research')).status,400);
 await send('/api/demands/real-task/status',buyer,{status:'closed'},'PATCH');related=await (await fetch(s.baseUrl+'/api/public/related?contentId='+row.id)).json();assert.equal(related.tasks.length,0);
 assert.equal((await fetch(s.baseUrl+'/api/public/related?taskId=real-task')).status,404);
});
test('publishing incomplete tutorials or no-longer-public references is rejected',async t=>{
 const s=await startTestServer({businessFixture:fixture()});t.after(s.stop);const author=await login(s);
 const patch={displayTitle:'Incomplete tutorial',summary:'This summary has more than twenty characters for a draft.',authorName:'Editor',rightsNote:'Original content',contentType:'tutorial',applicationDirections:[],topic:null};
 const row=(await (await fetch(s.baseUrl+'/api/admin/news-localizations',{method:'PUT',headers:author,body:JSON.stringify({kind:'news',expectedRevision:0,patch})})).json()).item;
 assert.equal((await fetch(s.baseUrl+'/api/admin/news-localizations/'+row.id+'/submit',{method:'POST',headers:author,body:JSON.stringify({expectedRevision:row.revision})})).status,400);
 const linked=(await (await fetch(s.baseUrl+'/api/admin/news-localizations',{method:'PUT',headers:author,body:JSON.stringify({kind:'news',expectedRevision:0,patch:{...patch,contentType:'news',relatedTaskIds:['real-task']}})})).json()).item;
 const buyer=await login(s,'other');await fetch(s.baseUrl+'/api/demands/real-task/status',{method:'PATCH',headers:buyer,body:JSON.stringify({status:'closed'})});
 assert.equal((await fetch(s.baseUrl+'/api/admin/news-localizations/'+linked.id+'/submit',{method:'POST',headers:author,body:JSON.stringify({expectedRevision:linked.revision})})).status,409);
});
test('a case can be rejected after its provider withdraws, but cannot be approved',async t=>{
 const s=await startTestServer({businessFixture:fixture()});t.after(s.stop);const author=await login(s),reviewer=await login(s,'reviewer'),provider=await login(s,'member');
 const send=(path,headers,body,method='POST')=>fetch(s.baseUrl+path,{method,headers,body:JSON.stringify(body)});
 let row=(await (await send('/api/admin/public-cases',author,{expectedRevision:0,patch:casePatch},'PUT')).json()).item;const path='/api/admin/public-cases/'+row.id;
 row=(await (await send(path+'/submit',author,{expectedRevision:row.revision})).json()).item;
 assert.equal((await send('/api/me/provider-profile',provider,{displayName:'Provider',published:false},'PUT')).status,200);
 assert.equal((await send(path+'/approve',reviewer,{expectedRevision:row.revision})).status,409);const r=await send(path+'/reject',reviewer,{expectedRevision:row.revision});assert.equal(r.status,200);assert.equal((await r.json()).item.status,'rejected');
});

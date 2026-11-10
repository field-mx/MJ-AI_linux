import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {publicApplications,resolveApplications,validateApplications,applicationHash} from '../../server/domain/applications.mjs';import {emptyContent} from '../../server/storage/content-store.mjs';
const config=JSON.parse(readFileSync(new URL('../../config/ai-applications.json',import.meta.url)));
test('the existing guides retain their IDs and examples remain separate from sourced author materials',()=>{
 const s=emptyContent(),d=publicApplications(s,config,null);assert.equal(d.total,11);assert.deepEqual(d.items.filter(a=>a.kind==='editorial_guide').map(a=>a.id),s.applications.map(a=>a.id));
 for(const a of d.items.filter(a=>a.kind==='editorial_guide')){assert.match(a.sourceNature,/非实际效果证明/);assert.equal(a.source,null);assert.equal(a.publishedAt,null);assert.deepEqual(a.evidenceUrls,[]);assert.equal(a.problem,a.task);}
 const qwen=d.items.find(a=>a.id==='app-source-qwen-image');assert.match(qwen.sourceNature,/模型卡/);assert.match(qwen.limitations,/qwen-research/);assert.equal(qwen.publishedAt,null);assert.ok(qwen.evidenceUrls[0].startsWith('https://'));assert.equal(qwen.source.check,null);
 const research=publicApplications(s,config,null,{industry:'research',task:'programming'});assert.ok(research.items.some(a=>a.id==='app-source-torchneuron'));assert.ok(research.items.every(a=>a.industryIds.includes('research')&&a.taskIds.includes('programming')));
 assert.equal(publicApplications(s,config,null,{industry:'manufacturing',task:'art'}).total,0);assert.throws(()=>publicApplications(s,config,null,{industry:'unknown'}),{status:400});assert.throws(()=>publicApplications(s,config,null,{task:'unknown'}),{status:400});
});
test('withdrawal and source-identity conflicts cannot be bypassed by configured defaults, and editorial mapping changes stay on the same ID',()=>{
 const seed=config.cases[0],s={...emptyContent(),applications:[...emptyContent().applications,{...seed,industryIds:['research'],taskIds:['research'],task:'Protected editorial task'}]};
 let d=publicApplications(s,config,null,{id:seed.id});assert.equal(d.items[0].task,'Protected editorial task');assert.deepEqual(d.items[0].industryIds,['research']);assert.equal(d.items[0].id,seed.id);
 s.applications.at(-1).published=false;d=publicApplications(s,config,null,{id:seed.id});assert.equal(d.total,0);assert.equal(d.meta.selectedMissing,true);
 s.applications.at(-1).published=true;const withdrawnConfig=structuredClone(config);withdrawnConfig.cases[0].published=false;assert.equal(publicApplications(s,withdrawnConfig,null,{id:seed.id}).total,0);
 s.applications.at(-1).sourceId='foreign-source';assert.equal(publicApplications(s,config,null,{id:seed.id}).total,0);
 s.applications.push({id:'unregistered-source',kind:'source_case',sourceId:'not-approved'});assert.ok(!resolveApplications(s,config).some(a=>a.id==='unregistered-source'));
});
test('public source checks are bounded and internal notes/baselines/raw source text never escape',()=>{
 const seed=config.cases[0],secret='PRIVATE_SENTINEL',s={...emptyContent(),applications:[{...seed,sourceExcerpt:('one two three four five six seven eight nine ten ').repeat(30),sourceSnapshot:{private:secret},sourceConflict:{fields:['task'],checkedAt:'2026-11-10T00:00:00Z'},privateNote:secret}],applicationSources:[{id:seed.sourceId,name:'Source',status:'stale',lastCheckOutcome:'fetch_error',needsCheck:true,lastError:secret,validators:{etag:secret},policyHash:applicationHash('policy')} ]};
 const d=publicApplications(s,config,null,{id:seed.id}),a=d.items[0];assert.equal(a.source.check.lastCheckOutcome,'fetch_error');assert.equal(a.needsCheck,true);assert.ok(!JSON.stringify(d).includes(secret));assert.ok(!JSON.stringify(d).includes('sourceSnapshot'));
 const n=(a.source.title+' '+(a.source.excerpt||'')).match(/[\p{L}\p{N}]+(?:[’'-][\p{L}\p{N}]+)*/gu)?.length||0;assert.ok(n<=25);
 const duplicate={...seed,id:'another-case',sourceTitle:'Another title',sourceExcerpt:'Another quoted paragraph'};const both=publicApplications(s,{...config,cases:[seed,duplicate]},null);const all=both.items.flatMap(a=>a.source?[a.source.title,a.source.excerpt]:[]).filter(Boolean).join(' ');assert.ok((all.match(/[\p{L}\p{N}]+(?:[’'-][\p{L}\p{N}]+)*/gu)||[]).length<=25);
});
test('application render revision ignores unrelated content checks but reflects app changes and readable check outcomes',()=>{
 const s=emptyContent(),d=publicApplications(s,config,null),other={...s,revision:99,generatedAt:'2026-11-10T01:00:00Z',news:[{id:'unrelated'}]};assert.equal(publicApplications(other,config,null).meta.applicationRevision,d.meta.applicationRevision);
 other.applicationSources=[{id:config.sources[0].id,name:'Source',lastCheckOutcome:'fetch_error',status:'stale',needsCheck:true}];assert.notEqual(publicApplications(other,config,null).meta.applicationRevision,d.meta.applicationRevision);
});
test('application schema accepts old guides and rejects malformed content, calendars and private source structures',()=>{
 validateApplications(emptyContent());validateApplications({...emptyContent(),applications:config.cases});
 for(const patch of [{task:{}},{inputExample:[]},{industryIds:{}},{aiAssistedSteps:[{}]},{published:'false'},{sourceTextHash:'bad'},{publishedAt:'2026-02-30'},{publishedAt:'2026-10-21T24:00:00Z'},{canonicalUrl:'https://user:secret@example.com/'},{taskTemplate:[]},{sourceSnapshot:[]},{sourceConflict:{fields:'bad'}}])assert.throws(()=>validateApplications({...emptyContent(),applications:[{...config.cases[0],...patch}]}));
 for(const patch of [{lastCheckOutcome:null},{lastCheckOutcome:'unknown'},{lastCheckOutcome:[]},{validatedSourceHash:'bad'},{validators:{etag:{}}}])assert.throws(()=>validateApplications({...emptyContent(),applicationSources:[{id:'s',name:'S',...patch}]}));
});

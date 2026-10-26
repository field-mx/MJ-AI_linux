import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

test('categories preserve legacy IDs and distinguish knowledge questions', async () => {
  const { normalizeTaskCategory, migrateTaskCategories } = await import('../../server/domain/task-category.mjs');
  assert.deepEqual(normalizeTaskCategory({lane:'expert'}), {category:'project',legacyLane:'expert'});
  assert.deepEqual(normalizeTaskCategory({category:'qa'}), {category:'qa',legacyLane:'qa'});
  assert.throws(()=>normalizeTaskCategory({category:'qa',lane:'quick'}));
  const input={demands:[{id:'one',lane:'expert'},{id:'two',lane:'other'}],messages:[{id:'m'}]};
  const first=migrateTaskCategories(input);
  assert.equal(first.store.demands[0].id,'one');
  assert.equal(first.store.demands[0].category,'project');
  assert.equal(first.store.demands[1].lane,'other');
  assert.deepEqual(first.store.messages,input.messages);
  assert.equal(migrateTaskCategories(first.store).changedCount,0);
});

test('model constraints never combine providers, units or unknown values', async()=>{
  const {selectModels} = await import('../../server/domain/model-selection.mjs');
  const models=[{id:'a',creatorRegion:'CN',capabilityEvidence:[{capability:'coding'}],accessModes:['api']},{id:'b',capabilityEvidence:[{capability:'coding'}],accessModes:['api']}];
  const offers=[{modelId:'a',providerId:'one',pricingMode:'api',currency:'USD',inputPerMillion:1,outputPerMillion:20},{modelId:'a',providerId:'two',pricingMode:'api',currency:'USD',inputPerMillion:20,outputPerMillion:1}];
  assert.equal(selectModels(models,offers,[],{pricingMode:'api',maxInput:5,maxOutput:5}).total,0);
  assert.equal(selectModels(models,offers,[],{capability:'coding',scope:'domestic'}).total,1);
  assert.equal(selectModels(models,offers,[],{capability:'image'}).total,0);
  assert.throws(()=>selectModels(models,offers,[],{pricingMode:'any',sort:'price_asc'}));
});

test('ranking scope, scenario and value ranking preserve comparable evidence',async()=>{
  const {resolveRankingSnapshot} = await import('../../server/domain/model-selection.mjs');
  const content={sources:[{id:'s',permissionStatus:'approved',priority:1,status:'ready'}],rankings:[{id:'snapshot',sourceId:'s',dimension:'coding',metricId:'code-v1',scoreUnit:'points',higherIsBetter:true,entries:[{modelId:'cn',creatorRegion:'CN',score:80,taskCost:2},{modelId:'world',creatorRegion:'US',score:90,taskCost:10},{modelId:'missing',score:100,taskCost:null}]}]};
  const a=resolveRankingSnapshot(content,{scope:'domestic',dimension:'coding',source:'auto'});
  assert.equal(a.snapshot.entries.length,1);
  assert.equal(a.snapshot.entries[0].modelId,'cn');
  assert.equal(resolveRankingSnapshot(content,{dimension:'research'}).snapshot,null);
  const value=resolveRankingSnapshot(content,{dimension:'coding',sort:'value'});
  assert.equal(value.snapshot.entries[0].modelId,'cn');
  assert.equal(value.snapshot.entries.length,2);
});

test('stale business snapshots merge concurrent additions without overwriting updates',async()=>{
  const {mergeSnapshotChanges}=await import('../../server/storage/business-store.mjs');
  const base={messages:[],users:[{id:'u',name:'Old',publicKey:null}]};
  const current={messages:[{id:'m1'}],users:[{id:'u',name:'New',publicKey:null}]};
  const local={messages:[{id:'m2'}],users:[{id:'u',name:'Old',publicKey:'key'}]};
  const result=mergeSnapshotChanges(base,local,current);
  assert.deepEqual(result.messages.map(x=>x.id),['m1','m2']);
  assert.deepEqual(result.users,[{id:'u',name:'New',publicKey:'key'}]);
});
test('writing the same business snapshot twice preserves concurrent records',async()=>{
 const {createBusinessStore}=await import('../../server/storage/business-store.mjs');
 const dir=mkdtempSync(join(tmpdir(),'business-')),path=join(dir,'store.json');
 try{writeFileSync(path,JSON.stringify({messages:[],users:[]}));const storage=createBusinessStore(path),a=storage.readStore(),b=storage.readStore();
  a.messages.push({id:'one'});storage.writeStore(a);b.messages.push({id:'two'});storage.writeStore(b);b.users.push({id:'user'});storage.writeStore(b);
  assert.deepEqual(JSON.parse(readFileSync(path)).messages.map(m=>m.id),['one','two']);
 }finally{rmSync(dir,{recursive:true,force:true});}
});

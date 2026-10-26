import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,readFileSync,rmSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {emptyContent,publishContentSnapshot,createContentStore} from '../../server/storage/content-store.mjs';

test('OpenRouter prices keep exact configuration, units and unknowns',async()=>{
 const {normalizeOpenRouter}=await import('../../server/content/normalize.mjs');
 const b=normalizeOpenRouter({data:[{id:'qwen/code:free',name:'Qwen Code',created:1,pricing:{prompt:'0',completion:'0'},architecture:{input_modalities:['text'],output_modalities:['text']}},{id:'qwen/code',name:'Qwen Code',created:1,pricing:{prompt:'0.000001',completion:'0.000002'},architecture:{input_modalities:['text'],output_modalities:['text']}}]}, {id:'or',homepageUrl:'https://openrouter.ai'},'2026-10-22T00:00:00Z');
 assert.notEqual(b.models[0].id,b.models[1].id);assert.equal(b.priceOffers[1].inputPerMillion,1);assert.equal(b.priceOffers[1].outputPerMillion,2);assert.equal(b.priceOffers[0].isTrial,true);
 assert.equal(b.models[0].creatorRegion,'CN');assert.ok(!b.models[0].capabilityEvidence.some(e=>e.capability==='frontend'));
});
test('Hugging Face news retains original date and canonical URL deduplication',async()=>{
 const {normalizeHuggingFace}=await import('../../server/content/normalize.mjs');
 const batch=normalizeHuggingFace([{id:'Qwen/Example',createdAt:'2026-10-01T00:00:00Z',lastModified:'2026-10-22T00:00:00Z',pipeline_tag:'text-generation'},{id:'Qwen/Example',createdAt:'2026-10-01T00:00:00Z'},{id:'Qwen/Unknown'}],{id:'hf',author:'Qwen'},'2026-10-22T10:00:00Z');
 assert.equal(batch.news.length,2);assert.equal(Date.parse(batch.news[0].publishedAt),Date.parse('2026-10-01T00:00:00Z'));assert.equal(batch.news[1].publishedAt,null);assert.notEqual(batch.news[0].publishedAt,batch.news[0].fetchedAt);
});
test('image-only model token metadata is not treated as a zero-cost text offer',async()=>{
 const {normalizeOpenRouter}=await import('../../server/content/normalize.mjs');
 const batch=normalizeOpenRouter({data:[{id:'vendor/image',name:'Image model',pricing:{prompt:'0',completion:'0'},architecture:{output_modalities:['image']}}]},{id:'catalog'},'2026-10-22T00:00:00Z');
 assert.equal(batch.models.length,1);assert.equal(batch.priceOffers.length,0);
});
test('source fetch rejects redirects, oversize, empty and retries 429 within bounds',async()=>{
 const {fetchSource}=await import('../../server/content/fetch-source.mjs');
 const source={endpoint:'https://huggingface.co/api/models?limit=6',allowedHosts:['huggingface.co']};
 await assert.rejects(fetchSource({...source,endpoint:'http://127.0.0.1/'},{fetchImpl:()=>{throw Error('must not fetch');}}),/HTTPS/);
 await assert.rejects(fetchSource(source,{fetchImpl:async()=>new Response('',{status:302,headers:{location:'http://127.0.0.1/'}})}),/redirect/i);
 await assert.rejects(fetchSource(source,{maxBytes:4,fetchImpl:async()=>new Response('[12345]')}),/large/i);
 await assert.rejects(fetchSource(source,{fetchImpl:async()=>new Response('[]')}),/empty/i);
 let count=0;await assert.rejects(fetchSource(source,{sleep:async()=>{},fetchImpl:async()=>{count++;return new Response('',{status:429});}}),/429/);assert.equal(count,2);
});
test('atomic publication retains previous, checks revision and respects writer lock',()=>{
 const dir=mkdtempSync(join(tmpdir(),'content-test-')),path=join(dir,'content.json');
 try{const a={...emptyContent(),revision:1};publishContentSnapshot(a,{targetPath:path});
  assert.throws(()=>publishContentSnapshot({...a,revision:2},{targetPath:path,expectedRevision:0}),/revision/);assert.equal(JSON.parse(readFileSync(path)).revision,1);
  writeFileSync(path+'.lock','locked');assert.throws(()=>publishContentSnapshot(a,{targetPath:path}),/EEXIST/);rmSync(path+'.lock');
  publishContentSnapshot({...a,revision:2},{targetPath:path,expectedRevision:1});assert.ok(existsSync(path+'.previous'));
  const read=createContentStore(path);assert.equal(read().revision,2);writeFileSync(path,'broken');assert.equal(read().revision,2);assert.ok(read().readError);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
test('failed sources preserve cached items and dry runs never publish',async()=>{
 const {runIngestion}=await import('../../server/content/ingestion.mjs');
 const dir=mkdtempSync(join(tmpdir(),'ingestion-test-')),path=join(dir,'content.json');
 try{const previous={...emptyContent(),revision:1,sources:[{id:'hf',lastSuccessAt:'2026-10-01T00:00:00Z',status:'ready'}],news:[{id:'old',sourceId:'hf',canonicalUrl:'https://huggingface.co/Qwen/old'}]};publishContentSnapshot(previous,{targetPath:path});
  const sources=[{id:'hf',permissionStatus:'approved',adapter:'huggingface',endpoint:'https://huggingface.co/api/models',allowedHosts:['huggingface.co']}];
  const report=await runIngestion({sources,outputPath:path,dryRun:true,fetchImpl:async()=>new Response('[]')});assert.equal(report.sources[0].ok,false);assert.equal(JSON.parse(readFileSync(path)).revision,1);
  await runIngestion({sources,outputPath:path,fetchImpl:async()=>new Response('[]')});const after=JSON.parse(readFileSync(path));assert.equal(after.news[0].id,'old');assert.equal(after.sources[0].status,'stale');
 }finally{rmSync(dir,{recursive:true,force:true});}
});
test('RSS preserves provenance, strips markup and rejects malformed or external entities',async()=>{
 const {normalizeFeed}=await import('../../server/content/normalize.mjs');
 const xml='<rss><channel><item><title><![CDATA[New AI & tools]]></title><link>https://huggingface.co/blog/example</link><pubDate>Thu, 22 Oct 2026 00:00:00 GMT</pubDate></item></channel></rss>';
 const batch=normalizeFeed(xml,{id:'blog'},'2026-10-22T12:00:00Z');assert.equal(batch.news[0].displayTitle,'New AI & tools');assert.equal(batch.news[0].sourceId,'blog');assert.equal(batch.news[0].publishedAt,'2026-10-22T00:00:00.000Z');
 assert.throws(()=>normalizeFeed('<!DOCTYPE x SYSTEM "file:///etc/passwd">'+xml,{id:'blog'},'now'),/Invalid/);
 assert.throws(()=>normalizeFeed('<rss><item>',{id:'blog'},'now'),/Invalid/);
});
test('sources without approval are not fetched',async()=>{
 const {runIngestion}=await import('../../server/content/ingestion.mjs');const dir=mkdtempSync(join(tmpdir(),'unapproved-'));
 try{let calls=0;const report=await runIngestion({sources:[{id:'pending',adapter:'rss',permissionStatus:'pending'}],outputPath:join(dir,'content.json'),dryRun:true,fetchImpl:async()=>{calls++;throw Error('not permitted');}});assert.equal(calls,0);assert.equal(report.sources[0].skipped,true);}finally{rmSync(dir,{recursive:true,force:true});}
});

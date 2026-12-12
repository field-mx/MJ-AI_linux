import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,renameSync,rmSync,utimesSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createContentStore,emptyContent} from '../../server/storage/content-store.mjs';
import {createNewsRefresh} from '../../server/content/news-refresh.mjs';
import {handleRedesign} from '../../server/routes/redesign.mjs';

const at='2026-01-01T00:00:00.000Z';
function fixture(t){
 const dir=mkdtempSync(join(tmpdir(),'public-content-'));
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const path=join(dir,'content.json');
 function replace(revision){
  const content={...emptyContent(),revision,
   sources:[{id:'bench',kind:'ranking',name:'Bench',adapter:'manual',permissionStatus:'approved',status:'ready',lastSuccessAt:at,staleAfterSeconds:60,
    endpoint:'https://example.org/internal-only',lastError:'internal-only',validators:{etag:'internal-only'},customField:'internal-only'}],
   models:[{id:'model',displayName:'Model',creatorName:'Creator'}],
   rankings:[{id:'ranking',dimension:'coding',sourceId:'bench',entries:[{modelId:'model',score:revision}],higherIsBetter:true}],
   news:[{id:'article',canonicalUrl:'https://example.org/story',sourceId:'bench',displayTitle:'Story '+revision,internal:'internal-only'}]};
  writeFileSync(path+'.tmp',JSON.stringify(content));
  // Same mtime, same byte length, different file identity.
  utimesSync(path+'.tmp',new Date(at),new Date(at));
  renameSync(path+'.tmp',path);
 }
 replace(1);
 return {path,replace,read:createContentStore(path)};
}

test('public snapshot is immutable, reloads atomic replacements and recovers from invalid or missing files',t=>{
 const {path,replace,read}=fixture(t);
 const first=read();
 assert.equal(first.revision,1);
 assert.equal(first.readError,undefined);
 assert.throws(()=>{first.news[0].displayTitle='changed';},TypeError);
 assert.throws(()=>{first.rankings[0].entries.push({});},TypeError);
 first.sources[0].name='changed';
 assert.equal(read().sources[0].name,'Bench');
 assert.strictEqual(read().news,first.news);
 writeFileSync(path+'.practices.json',JSON.stringify({schemaVersion:1,lastCheckedAt:at,lastContentChangeAt:null,records:[],sources:[]}));
 assert.ok(Object.isFrozen(read().practiceIndex.records));
 assert.strictEqual(read().news,first.news);
 replace(2);
 const next=read();
 assert.equal(next.news[0].displayTitle,'Story 2');
 assert.equal(first.news[0].displayTitle,'Story 1');
 for(const invalid of ['{','{"contentSchemaVersion":1}']){
  writeFileSync(path,invalid);
  assert.ok(read().readError);
  assert.strictEqual(read().news,next.news);
 }
 rmSync(path);
 assert.ok(read().readError);
 replace(3);
 assert.equal(read().readError,undefined);
 assert.equal(read().revision,3);
});

test('ranking status ages, metadata reuses the request snapshot, and all source views hide internal fields',async t=>{
 const {path,replace,read}=fixture(t);
 let now=Date.parse(at);
 t.mock.method(Date,'now',()=>now);
 const newsRefresh=createNewsRefresh({sources:[],outputPath:path});
 const context={companyConfig:{companies:[],sources:[]},readContent:read,newsRefresh};
 async function request(route){
  let result;
  const sendJson=(_,code,data,headers)=>{
   assert.equal(code,200);
   assert.match(headers['cache-control'],/no-store/);
   assert.doesNotMatch(JSON.stringify(data),/internal-only/);
   result=data;
  };
  await handleRedesign({method:'GET'},{},new URL('https://example.org/api/public/'+route),{...context,sendJson});
  return result;
 }
 const first=read();
 const current=await request('rankings/status');
 const dashboard=await request('rankings?dashboard=1');
 assert.equal(dashboard.rankingRevision,current.rankingRevision);
 assert.equal(dashboard.boards[0].source.status,'ready');
 assert.equal(dashboard.availableSources[0].accessMode,'manual');
 assert.equal(dashboard.meta.sourceStates[0].hasError,true);
 assert.deepEqual((await request('rankings/purposes')).availableSources[0].dimensions,['coding']);
 now+=61000;
 assert.equal((await request('rankings?dashboard=1')).boards[0].source.status,'stale');
 const stale=await request('rankings/status');
 assert.notEqual(stale.rankingRevision,current.rankingRevision);
 replace(2);
 assert.notEqual((await request('rankings/status')).rankingRevision,stale.rankingRevision);
 assert.equal(newsRefresh.status().revision,2);
 context.readContent=()=>first;
 const article=await request('news/article');
 assert.equal(article.item.displayTitle,'Story 1');
 assert.equal(article.meta.newsRefresh.revision,1);
});

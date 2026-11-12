import test from 'node:test';import assert from 'node:assert/strict';import {mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {emptyContent,validateContent} from '../../server/storage/content-store.mjs';import {createLandscapeRefresh,parseConferenceStats} from '../../server/content/landscape.mjs';import {landscapeMonth,publicLandscape} from '../../server/domain/landscape.mjs';
const source={id:'iclr-2026',name:'ICLR',year:2026,endpoint:'https://example.org/stats',allowedHosts:['example.org'],requiredText:['ICLR 2026'],pattern:'ICLR 2026 received ([0-9,]+) valid submissions',seed:{submissions:10,scope:'valid submissions'}};
const config={year:2026,locations:[{companyId:'openai',city:'示意位置'},{companyId:'hidden',city:'不应公开'}],metrics:{scope:'No comparable global total'},conferences:[source,{...source,id:'unknown',name:'ICML',seed:undefined}]};
test('conference parser distinguishes unambiguous valid submissions from acceptance counts or missing official evidence',()=>{
 assert.equal(parseConferenceStats('<h1>ICLR 2026</h1><p>ICLR 2026 received <b>19,525</b> valid submissions; 5,355 accepted</p>',source),19525);
 for(const html of ['ICLR 2025 received 19000 valid submissions','ICLR 2026 accepted 5300 papers','ICLR 2026 received 10 valid submissions. ICLR 2026 received 11 valid submissions.'])assert.throws(()=>parseConferenceStats(html,source));
});
test('calendar month follows China time without turning unknown metrics into zero or leaking unlisted companies',()=>{
 assert.equal(landscapeMonth('2026-11-30T15:59:59Z'),'2026-11');assert.equal(landscapeMonth('2026-11-30T16:00:00Z'),'2026-12');
 const result=publicLandscape({...emptyContent(),privateNote:'SECRET'},config,{items:[{id:'openai'}]},null,{},'2026-11-12T00:00:00Z');assert.equal(result.marketCap,null);assert.equal(result.conferences[1].submissions,null);assert.doesNotMatch(JSON.stringify(result),/SECRET/);
});
test('public landscape keeps real sample scope, unknown totals, withdrawn statistics and distinct honest story slots',()=>{
 const snapshot={...emptyContent(),news:[{id:'a',sourceId:'public',displayTitle:'AI政策与产业',canonicalUrl:'https://example.org/a',publishedAt:'2026-11-01',published:true},{id:'private',sourceId:'public',displayTitle:'研究论文',canonicalUrl:'https://example.org/private',published:false}],landscapeSources:[{id:source.id,status:'ready',month:'2026-11',submissions:12,published:false,privateNote:'SECRET'}]};
 const data=publicLandscape(snapshot,config,{items:[{id:'openai'}]},null,{},'2026-11-12T00:00:00Z');assert.equal(data.companyCount,1);assert.equal(data.marketCap,null);assert.deepEqual(data.valuationSeries,[]);assert.equal(data.locations.length,1);assert.equal(data.conferences[0].submissions,null);assert.equal(data.conferences[1].submissions,null);assert.equal(data.stories.filter(s=>s.item).length,1);assert.doesNotMatch(JSON.stringify(data),/SECRET|example.org\/private|不应公开/);
});
test('optional monthly cache remains backward compatible and rejects malformed numeric state',()=>{
 assert.equal(validateContent(emptyContent()).revision,0);for(const submissions of [-1,0,'100',{},Infinity])assert.throws(()=>validateContent({...emptyContent(),landscapeSources:[{id:'x',month:'2026-11',status:'ready',submissions}]}));
});
test('the same original article under different legacy ids or tracking URLs occupies only one topic slot',()=>{
 const news=['one','two','three'].map((id,i)=>({id,sourceId:'public',displayTitle:'AI生活政策研究',canonicalUrl:'https://example.org/original'+(i?'?utm_source=legacy'+i:'#section'),publishedAt:'2026-11-01',published:true}));
 const data=publicLandscape({...emptyContent(),news},config,{items:[]},null,{},'2026-11-12T00:00:00Z');assert.equal(data.stories.filter(s=>s.item).length,1);
});
test('future public news and damaged optional states cannot masquerade as current verified content',()=>{
 const future={id:'future',sourceId:'public',displayTitle:'未来研究论文',canonicalUrl:'https://example.org/future',publishedAt:'2099-01-01'};
 const data=publicLandscape({...emptyContent(),news:[future]},config,{items:[]},null,{},'2026-11-12T00:00:00Z');assert.equal(data.stories.filter(s=>s.item).length,0);
 for(const extra of [{published:'false'},{lastSuccessAt:{privateReason:'SECRET'}},{month:'2026-99'},{lastSuccessMonth:[] }])assert.throws(()=>validateContent({...emptyContent(),landscapeSources:[{id:'a',status:'ready',month:'2026-11',submissions:10,...extra}]}));
 assert.throws(()=>validateContent({...emptyContent(),landscapeRefresh:{lastCompletedAt:{privateReason:'SECRET'}}}));
 const malformed=publicLandscape({...emptyContent(),landscapeSources:[{id:source.id,lastSuccessAt:{privateReason:'SECRET'}}]},config,{items:[]},null,{},'2026-11-12T00:00:00Z');assert.equal(malformed.conferences[0].lastSuccessAt,null);assert.doesNotMatch(JSON.stringify(malformed),/SECRET|公开来源自动核对/);
});
test('monthly source checks coalesce, keep valid data through failure and recover under the content lock',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'mijie-landscape-')),outputPath=join(dir,'content.json');writeFileSync(outputPath,JSON.stringify({...emptyContent(),revision:1,news:[{id:'retain',sourceId:'keep',canonicalUrl:'https://example.org/keep'}]}));
 let clock=Date.parse('2026-11-12T00:00:00Z'),calls=0,mode='ok',value=100;
 const fetchImpl=async()=>{calls++;if(mode==='fail')throw Error('isolated failure');return new Response('ICLR 2026 received '+value+' valid submissions',{status:200,headers:{etag:'"'+value+'"'}});};
 const service=createLandscapeRefresh({config:{conferences:[source]},outputPath,fetchImpl,now:()=>clock});
 try{
  service.trigger();service.trigger();await service.settled();assert.equal(calls,1);let data=JSON.parse(readFileSync(outputPath));assert.equal(data.landscapeSources[0].submissions,100);assert.equal(data.news[0].id,'retain');
  clock+=86400000;service.trigger();await service.settled();assert.equal(calls,1,'ready source only once per month');
  clock=Date.parse('2026-12-01T00:00:00Z');mode='fail';service.trigger();await service.settled();data=JSON.parse(readFileSync(outputPath));assert.equal(data.landscapeSources[0].submissions,100);assert.equal(data.landscapeSources[0].status,'stale');
  const afterFailure=calls;service.trigger();await service.settled();assert.equal(calls,afterFailure,'failure backoff');
  clock+=3600001;mode='ok';value=101;service.trigger();await service.settled();data=JSON.parse(readFileSync(outputPath));assert.equal(data.landscapeSources[0].submissions,101);assert.equal(data.landscapeSources[0].lastSuccessMonth,'2026-12');assert.equal(data.news[0].id,'retain');
 }finally{service.stop();rmSync(dir,{recursive:true,force:true});}
});
test('changed parsing policy cannot reuse an old validator after a failed first request',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'mijie-landscape-policy-')),outputPath=join(dir,'content.json'),local={conferences:[{...source}]};writeFileSync(outputPath,JSON.stringify(emptyContent()));let clock=Date.parse('2026-11-12T00:00:00Z'),mode='ok';const requests=[];
 const fetchImpl=async(url,options)=>{requests.push(options.headers);if(mode==='fail')throw Error('isolated failure');if(mode==='304')return new Response(null,{status:304});return new Response('ICLR 2026 received 101 valid submissions',{headers:{etag:'"old-validator"'}});};
 const service=createLandscapeRefresh({config:local,outputPath,fetchImpl,now:()=>clock});try{
  service.trigger();await service.settled();local.conferences[0].pattern='ICLR 2026 counted ([0-9,]+) valid submissions';mode='fail';service.trigger();await service.settled();let state=JSON.parse(readFileSync(outputPath)).landscapeSources[0];assert.deepEqual(state.validators,{});
  clock+=3600001;mode='304';service.trigger();await service.settled();state=JSON.parse(readFileSync(outputPath)).landscapeSources[0];assert.equal(state.status,'stale');assert.equal(state.submissions,101);assert.equal(requests.at(-1)['if-none-match'],undefined);
 }finally{service.stop();rmSync(dir,{recursive:true,force:true});}
});

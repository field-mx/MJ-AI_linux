import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs';import {join} from 'node:path';import {tmpdir} from 'node:os';
import {parseValuationSource} from '../../server/content/valuations.mjs';import {publicValuations,validateValuations,valuationPolicyHash} from '../../server/domain/valuations.mjs';import {createLandscapeRefresh} from '../../server/content/landscape.mjs';import {emptyContent,validateContent} from '../../server/storage/content-store.mjs';
const at='2026-11-12T00:00:00.000Z',point=(date,usd,period='year-end')=>({date,usd,period}),listed={id:'listed-nvidia',companyId:'nvidia',name:'NVIDIA',kind:'listed',endpoint:'https://example.org/nvidia',allowedHosts:['example.org'],requiredText:['Market capitalization of NVIDIA'],firstYear:2014,seed:{points:[point('2025-12-31',4.638e12),point('2026-11-12',4.195e12,'as-of')]}};
const html='<h1>Market capitalization of NVIDIA</h1><h2>End of year Market Cap</h2><table><tr><td>2026</td><td>$4.195 T</td></tr><tr><td>2025</td><td>$4.638 T</td></tr></table>';
const privateSource={id:'private-openai',companyId:'openai',name:'OpenAI',kind:'private',endpoint:'https://example.org/openai',allowedHosts:['example.org'],eventDate:'2025-03-31',requiredText:['OpenAI'],pattern:'\\$([0-9,.]+)\\s*(?:billion|B)\\s+post.money',seed:{points:[point('2025-03-31',300e9,'funding-round')]}};
test('listed history keeps end of year distinct from current as-of and never substitutes revenue',()=>{
 assert.deepEqual(parseValuationSource(html,listed,at),listed.seed.points);
 for(const value of [html.replace('NVIDIA','Another company'),html.replace('End of year Market Cap','Revenue'),html.replace('$4.195 T','-$4.195 T'),html.replace('</table>','<tr><td>2025</td><td>$4.638 T</td></tr></table>')])assert.throws(()=>parseValuationSource(value,listed,at));
});
test('official financing parser selects dated post-money valuation rather than amount raised',()=>{
 const body='OpenAI March 31, 2025 announced $40 billion funding at a $300 billion post-money valuation';assert.deepEqual(parseValuationSource(body,privateSource,at),privateSource.seed.points);
 for(const text of [body.replace('March 31, 2025','March 31, 2026'),body.replace('post-money','pre-money'),body+' and $350 billion post-money',body.replace('OpenAI','Other')])assert.throws(()=>parseValuationSource(text,privateSource,at));
});
test('aggregate only sums complete identical dates and periods, preserves gaps and strips private cache fields',()=>{
 const second={...listed,id:'listed-two',name:'Second',seed:{points:[point('2025-12-31',1e12),point('2026-11-11',2e12,'as-of')]}};
 const result=publicValuations({}, {sources:[listed,second,privateSource]},at);assert.equal(result.listed.points[0].usd,5.638e12);assert.equal(result.listed.points[1].usd,null);assert.equal(result.listed.points[2].usd,null);assert.equal(result.privateCompanies[0].points[0].usd,300e9);
 const withdrawn=publicValuations({valuationSources:[{id:listed.id,published:false,secret:'SECRET'}]}, {sources:[listed,second]},at);assert.ok(withdrawn.listed.points.every(p=>p.usd===null));assert.doesNotMatch(JSON.stringify(withdrawn),/SECRET/);
 const future={...privateSource,id:'future',seed:{points:[point('2099-01-01',1e9,'funding-round')]}};assert.equal(publicValuations({}, {sources:[future]},at).privateCompanies[0].points.length,0);
});
test('valuation cache rejects malformed dates/units and old content remains compatible',()=>{
 assert.doesNotThrow(()=>validateContent(emptyContent()));for(const p of [point('2026-02-30',1e9),point('2026-01-01',-1),point('2026-01-01','100'),point('2026-01-01',Infinity),point('2026-01-01',1e9,'investment')])assert.throws(()=>validateValuations({valuationSources:[{id:'a',status:'ready',points:[p]}]}));
 assert.throws(()=>validateValuations({valuationSources:[{id:'a',status:'ready',published:'false'}]}));
 const leaked=publicValuations({valuationSources:[{id:listed.id,dataPolicyHash:'old',points:[point('2025-12-31',123)],lastSuccessAt:at}]},{sources:[listed]},at);assert.equal(leaked.sources[0].points[0].usd,4.638e12);assert.equal(leaked.sources[0].lastSuccessAt,null);
});
test('daily valuation refresh retains reliable history on failures, validates304 and respects withdrawal under content lock',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'mijie-values-')),outputPath=join(dir,'content.json');writeFileSync(outputPath,JSON.stringify({...emptyContent(),revision:1,news:[{id:'keep',sourceId:'x',canonicalUrl:'https://example.org/keep'}]}));
 let clock=Date.parse(at),mode='ok',calls=0;const requests=[];
 const config={conferences:[],valuations:{sources:[listed]}},fetchImpl=async(url,options)=>{calls++;requests.push(options.headers);if(mode==='fail')throw Error('isolated failure');if(mode==='304')return new Response(null,{status:304});return new Response(html,{headers:{etag:'"known"'}});};
 const service=createLandscapeRefresh({config,outputPath,now:()=>clock,fetchImpl});
 try{
  service.trigger();service.trigger();await service.settled();assert.equal(calls,1);let data=JSON.parse(readFileSync(outputPath));assert.equal(data.valuationSources[0].status,'ready');assert.equal(data.valuationSources[0].dataPolicyHash,valuationPolicyHash(listed));assert.equal(data.news[0].id,'keep');
  clock+=3600001;service.trigger();await service.settled();assert.equal(calls,1);
  clock+=86400000;mode='fail';service.trigger();await service.settled();data=JSON.parse(readFileSync(outputPath));assert.equal(data.valuationSources[0].status,'stale');assert.deepEqual(data.valuationSources[0].points,listed.seed.points);const failed=calls;service.trigger();await service.settled();assert.equal(calls,failed);
  clock+=3600001;mode='304';service.trigger();await service.settled();data=JSON.parse(readFileSync(outputPath));assert.equal(data.valuationSources[0].status,'ready');assert.equal(requests.at(-1)['if-none-match'],'"known"');
  config.valuations.sources=[{...listed,requiredText:['new-policy']}];service.trigger();await service.settled();data=JSON.parse(readFileSync(outputPath));assert.equal(data.valuationSources[0].status,'unavailable');assert.equal(requests.at(-1)['if-none-match'],undefined);
  data.valuationSources[0].published=false;writeFileSync(outputPath,JSON.stringify(data));clock+=3600001;mode='ok';service.trigger();await service.settled();assert.equal(JSON.parse(readFileSync(outputPath)).valuationSources[0].published,false);
 }finally{service.stop();rmSync(dir,{recursive:true,force:true});}
});
test('curated source config uses distinct six-company complete history and official private dates',()=>{
 const config=JSON.parse(readFileSync(new URL('../../config/ai-valuations.json',import.meta.url),'utf8')),data=publicValuations({},config,at);
 assert.equal(data.listed.companyCount,6);assert.equal(data.listed.points[0].date,'2014-12-31');assert.equal(data.listed.points.at(-1).usd,13523700000000);assert.equal(data.privateCompanies.length,2);assert.equal(data.privateCompanies.flatMap(c=>c.points).length,6);assert.equal(data.privateCompanies.find(c=>c.companyId==='anthropic').points.at(-1).usd,965e9);
 const seriesG=config.sources.find(s=>s.id==='private-anthropic-2026-02-12');assert.equal(parseValuationSource('Anthropic Feb 12, 2026. Related: $965B post-money. We raised $30 billion, valuing Anthropic at $380 billion post-money.',seriesG,at)[0].usd,380e9);
 const openai2026=config.sources.find(s=>s.id==='private-openai-2026-03-31');assert.equal(parseValuationSource('OpenAI March 31, 2026. Today, we closed our latest funding round with $122 billion in committed capital at a post money valuation of $852 billion.',openai2026,at)[0].usd,852e9);
});

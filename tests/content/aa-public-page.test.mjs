import test from 'node:test';
import assert from 'node:assert/strict';
import {runIngestion} from '../../server/content/ingestion.mjs';
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {emptyContent} from '../../server/storage/content-store.mjs';
const source={id:'aa-public-page',name:'AA public page',kind:'ranking',adapter:'aa-public-page',endpoint:'https://artificialanalysis.ai/zh',homepageUrl:'https://artificialanalysis.ai/zh',allowedHosts:['artificialanalysis.ai'],format:'html',permissionStatus:'approved',accessMode:'public_page'};
const creator={name:'OpenAI',country:'us'};
const main=[{id:'a',slug:'alpha',name:'Alpha',creator,releaseDate:'2026-10-01',intelligenceIndex:70,intelligenceIndexCostPerTask:{total:0},medianOutputSpeed:100,scicode:.5},{id:'b',slug:'beta',name:'Beta',creator,releaseDate:'2026-10-02',intelligenceIndex:65,intelligenceIndexCostPerTask:{total:2},medianOutputSpeed:null,scicode:.4}];
const cap=[{id:'a',capabilities:{financeAndAccounting:88,legal:0}},{id:'b',capabilities:{financeAndAccounting:null,legal:70}}];
const page=()=>'<script>self.__next_f.push('+JSON.stringify([1,'1:'+JSON.stringify({initialData:main})+'\n2:'+JSON.stringify({initialData:cap})+'\n'])+')</script>';
test('AA public HTML uses exact IDs for specialized scores, leaves absent values missing and preserves cache on schema failure',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'aa-public-')),path=join(dir,'content.json');try{
  writeFileSync(path,JSON.stringify(emptyContent()));let body=page();const fetchImpl=async()=>new Response(body,{headers:{'content-type':'text/html'}});
  let report=await runIngestion({sources:[source],outputPath:path,fetchImpl});assert.equal(report.sources[0].ok,true);
  let result=JSON.parse(readFileSync(path));const finance=result.rankings.find(r=>r.dimension==='finance'),overall=result.rankings.find(r=>r.dimension==='overall');assert.equal(finance.entries.length,1);assert.equal(finance.entries[0].score,88);assert.equal(finance.entries[0].taskCost,null);assert.equal(finance.entries[0].modelId,overall.entries[0].modelId);assert.equal(overall.entries[0].taskCost,0);assert.equal(result.rankings.find(r=>r.dimension==='legal').entries.at(-1).score,0);
  const previous=structuredClone(result.rankings),success=result.sources[0].lastSuccessAt;body='<script>throw Error("must never execute")</script>';report=await runIngestion({sources:[source],outputPath:path,fetchImpl});assert.equal(report.sources[0].ok,false);result=JSON.parse(readFileSync(path));assert.deepEqual(result.rankings,previous);assert.equal(result.sources[0].lastSuccessAt,success);assert.equal(result.sources[0].status,'stale');
 }finally{rmSync(dir,{recursive:true,force:true});}
});

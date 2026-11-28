import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {capitalPath,createCapitalReader,loadCapitalConfig,publicCapital,refreshCapital,selectEdgarIpo,validateCapitalConfig} from '../../server/content/learn-capital.mjs';

const seed={id:'tracked-ai-offering',company:'Tracked AI',market:'美国 · 拟 Nasdaq',stage:'filed',date:'2026-11-18',dateKind:'actual',url:'https://www.sec.gov/Archives/seed.htm',source:'SEC EDGAR',secCik:'0002118192',secFileNumber:'333-12345'};
const config={symbols:[{id:'nasdaq-one',name:'Test Holdings',symbol:'ONE',exchange:'Nasdaq',currency:'USD',url:'https://www.nasdaq.com/market-activity/stocks/one',theme:'AI 基础设施',quote:{price:123}}],ipos:[seed]};
const time=Date.parse('2026-11-25T00:00:00.700Z');
const record=(form,day,num=seed.secFileNumber,n=7)=>[form,num,day,'0002118192-26-'+String(n).padStart(6,'0')];
const batch=(...rows)=>({cik:2118192,filings:{recent:Object.fromEntries(['form','fileNumber','filingDate','accessionNumber'].map((key,index)=>[key,rows.map(row=>row[index])]))}});
const json=(value,headers)=>new Response(JSON.stringify(value),{headers});

test('EDGAR uses exact filer + registration number and only public supported evidence',()=>{
 let data=batch(record('S-1','2026-11-18'),record('8-A12B','2026-11-24'),record('RW','2026-11-23','333-67890'),record('F-1/A','2026-11-21',seed.secFileNumber,8),record('424B4','2026-11-26',seed.secFileNumber,9));
 const current=selectEdgarIpo(data,seed,time);
 assert.equal(current.stage,'review');
 assert.equal(current.dateKind,'actual');
 assert.equal(current.url,'https://www.sec.gov/Archives/edgar/data/2118192/000211819226000008/0002118192-26-000008-index.htm');
 const priced=record('424B4','2026-11-23',seed.secFileNumber,10);
 data=batch(...[record('S-1','2026-11-18'),priced]);
 assert.equal(selectEdgarIpo(data,seed,time).stage,'priced');
 assert.equal(selectEdgarIpo(batch(priced,record('RW','2026-11-24',seed.secFileNumber,11)),seed,time).stage,'withdrawn');
 assert.throws(()=>selectEdgarIpo({...data,cik:1},seed,time),/Unexpected EDGAR/);
 assert.throws(()=>selectEdgarIpo(batch(record('F-1','2026-11-31')),seed,time),/Invalid tracked/);
 assert.equal(selectEdgarIpo(batch(record('DRS','2026-11-20')),seed,time),null);
});

test('verified listings and expected dates are distinguished; unauthorized values never enter public output',()=>{
 assert.ok(loadCapitalConfig().ipos.length>=3);
 assert.throws(()=>validateCapitalConfig({...config,ipos:[seed,{...seed,id:'other'}]}),/Invalid EDGAR watchlist/);
 const expected={...seed,id:'planned',stage:'priced',date:'2026-11-26',dateKind:'expected',secCik:undefined,secFileNumber:undefined};
 const listed={...seed,stage:'listed',date:'2026-11-21',url:'https://www.nasdaq.com/official/listing'};
 const live={id:seed.id,watch:'2118192:333-12345',lastAttemptAt:new Date(time).toISOString(),lastSuccessAt:new Date(time).toISOString(),failures:0,item:selectEdgarIpo(batch(record('424B4','2026-11-24')),seed,time)};
 const view=publicCapital({...config,ipos:[listed,expected]}, {feeds:[live]}, {now:time});
 assert.equal(view.ipos.items[0].dateKind,'expected');
 assert.equal(view.ipos.items[1].stage,'listed');
 assert.match(view.ipos.items[1].url,/www\.nasdaq\.com/);
 assert.equal(view.ipos.status,'ready');
 assert.equal(view.quotes.status,'not_connected');
 assert.ok(!('quote' in view.quotes.symbols[0]));
 assert.ok(!('secCik' in view.ipos.items[1]));
});

test('scheduled hour, conditional fetch, failure backoff and corrupt cache preserve verified IPOs',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'mijie-ipo-test-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const output=join(dir,'content-store.json'),path=capitalPath(output);
 writeFileSync(output,'untouched\n');
 let now=time,requests=0;
 let provider=()=>json(batch(record('F-1/A','2026-11-24',seed.secFileNumber,8)),{etag:'"verified"'});
 const check=opts=>refreshCapital({outputPath:output,config,now:()=>now,fetchImpl:(url,options)=>{requests++;assert.equal(url.href,'https://data.sec.gov/submissions/CIK0002118192.json');assert.equal(options.redirect,'error');return provider(options);},...opts});
 const read=createCapitalReader(output,{config,now:()=>now});
 assert.equal(read().ipos.status,'pending');
 assert.equal((await check({dryRun:true})).ipoStatus,'ready');
 assert.equal(existsSync(path),false);
 await check();
 assert.equal(read().ipos.items[0].stage,'review');
 assert.equal((await check()).checked,0);
 const first=read().ipos.lastSuccessAt;
 now=Date.parse('2026-11-25T01:00:00.050Z'); // Timer fires a little earlier within the boundary than the previous hour.
 provider=options=>{assert.equal(options.headers['if-none-match'],'"verified"');return new Response(null,{status:304});};
 assert.equal((await check()).checked,1);
 assert.notEqual(read().ipos.lastSuccessAt,first);
 assert.equal(read().ipos.items[0].stage,'review');
 const healthy=read().ipos;
 provider=()=>new Response(null,{status:429});
 now=Date.parse('2026-11-25T02:00Z');
 assert.equal((await check()).failed,1);
 assert.equal(read().ipos.status,'stale');
 assert.equal(read().ipos.lastSuccessAt,healthy.lastSuccessAt);
 assert.deepEqual(read().ipos.items,healthy.items);
 now=Date.parse('2026-11-25T03:00Z');assert.equal((await check()).checked,1);
 now=Date.parse('2026-11-25T04:00Z');assert.equal((await check()).checked,0);
 const reads=requests;
 writeFileSync(path,'bad JSON');
 assert.equal(read().ipos.status,'stale');
 assert.deepEqual(read().ipos.items,healthy.items);
 const rebootReader=createCapitalReader(output,{config,now:()=>now});
 assert.equal(rebootReader().ipos.items[0].stage,'review');
 assert.equal(readFileSync(output,'utf8'),'untouched\n');
 assert.equal(requests,reads);
});

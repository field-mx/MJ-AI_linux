import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {startTestServer} from '../helpers/test-server.mjs';
import {capitalPath,loadCapitalConfig,refreshCapital} from '../../server/content/learn-capital.mjs';

test('capital view survives cache failure; its read-only API never exposes unauthorized prices',async t=>{
 const app=await startTestServer();
 t.after(app.stop);
 // The public endpoint is isolated from both business storage and the shared public content cache.
 const before=readFileSync(app.paths.business,'utf8');
 const get=()=>fetch(app.baseUrl+'/api/public/learn-capital');
 const publicInitial=await get();assert.equal(publicInitial.status,200);
 const initial=await publicInitial.json();
 const config=loadCapitalConfig();
 assert.equal(initial.quotes.symbols.length,config.symbols.length);
 assert.equal(initial.quotes.status,'not_connected');
 assert.ok(initial.quotes.symbols.every(({url,quote})=>url.startsWith('https://')&&quote===undefined));
 assert.ok(initial.ipos.items.some(row=>row.stage==='listed'&&row.url.startsWith('https://')));
 assert.equal((await fetch(app.baseUrl+'/api/public/learn-capital',{method:'POST'})).status,405);
 const now=Date.parse('2026-11-25T00:00:00Z');
 await refreshCapital({outputPath:app.paths.content,now:()=>now,fetchImpl:()=>new Response(null,{status:503})});
 writeFileSync(app.paths.content,'corrupt unrelated public content');
 const stale=await (await get()).json();
 assert.equal(stale.ipos.status,'stale');
 assert.deepEqual(stale.ipos.items,initial.ipos.items);
 assert.equal(readFileSync(app.paths.business,'utf8'),before);
 writeFileSync(capitalPath(app.paths.content),'invalid');
 assert.deepEqual((await (await get()).json()).ipos.items,initial.ipos.items);
});

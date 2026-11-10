import test from 'node:test';import assert from 'node:assert/strict';import {writeFileSync} from 'node:fs';
import {startTestServer} from '../helpers/test-server.mjs';
test('timeline is readable without login/private store and respects source precision',async t=>{
 const server=await startTestServer();t.after(server.stop);writeFileSync(server.paths.business,'broken private store');
 const response=await fetch(server.baseUrl+'/api/public/timeline');assert.equal(response.status,200);const body=await response.json();
 assert.ok(body.items.some(e=>e.eventDate==='1950-10'));assert.ok(body.items.some(e=>e.eventDate==='2022-11-30'));assert.equal(body.meta.scheduled,false);
 assert.ok(body.items.every(e=>e.canonicalUrl.startsWith('https://')&&e.meaning&&e.dateLabel));assert.ok(!JSON.stringify(body).includes('requiredText'));
});

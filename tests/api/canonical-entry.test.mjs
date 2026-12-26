import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {startTestServer} from '../helpers/test-server.mjs';
import {request as httpRequest} from 'node:http';
const get=(url,headers={})=>new Promise((resolve,reject)=>{const request=httpRequest(url,{headers},response=>{let body='';response.setEncoding('utf8');response.on('data',chunk=>body+=chunk);response.on('end',()=>resolve({status:response.statusCode,headers:{get:name=>response.headers[name.toLowerCase()]||null},text:async()=>body}));});request.on('error',reject);request.end();});
test('production legacy-host requests redirect before serving UI while the HTTPS gateway still serves the correct build',async t=>{
 const before=process.env.PUBLIC_SITE_URL;process.env.PUBLIC_SITE_URL='https://mijie.work';let server;
 try{server=await startTestServer({production:true});}finally{if(before===undefined)delete process.env.PUBLIC_SITE_URL;else process.env.PUBLIC_SITE_URL=before;}
 t.after(server.stop);
 const redirect=await get(server.baseUrl+'/?view=info',{host:'166.111.53.150:4173'});
 assert.equal(redirect.status,308);assert.equal(redirect.headers.get('location'),'https://mijie.work/?view=info');
 const gateway=await get(server.baseUrl+'/?view=info',{host:'mijie.work','x-forwarded-proto':'https','x-real-ip':'203.0.113.1'});
 assert.equal(gateway.status,200);assert.equal(gateway.headers.get('cache-control'),'no-cache, must-revalidate');assert.ok(gateway.headers.get('etag'));
 const html=await gateway.text();const version=JSON.parse(readFileSync(new URL('../../package.json',import.meta.url))).version;assert.ok(html.includes('v='+version));
 const code=await fetch(server.baseUrl+'/modules/info-feed-controls.js');assert.equal(code.headers.get('cache-control'),'no-cache, must-revalidate');
 for(const response of [gateway,code]){
  assert.equal(response.headers.get('cloudflare-cdn-cache-control'),'no-store');
  assert.equal(response.headers.get('cdn-cache-control'),'no-store');
  assert.doesNotMatch(response.headers.get('cache-control'),/\bno-transform\b/i);
 }
 assert.equal((await fetch(server.baseUrl+'/api/health')).status,200);
 assert.equal((await fetch(server.baseUrl+'/api/server/status',{headers:{'x-real-ip':'203.0.113.1','x-forwarded-proto':'https'}})).status,403);
});

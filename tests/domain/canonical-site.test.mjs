import test from 'node:test';
import assert from 'node:assert/strict';
const request=(peer,host,forwarded)=>({socket:{remoteAddress:peer},headers:{host,...(forwarded?{'x-forwarded-proto':forwarded,'x-real-ip':'203.0.113.1'}:{})}});
test('legacy IP, HTTP and www resolve to one fixed HTTPS origin and retain query parameters',async()=>{
 const {createCanonicalSitePolicy}=await import('../../server/security/canonical-site.mjs');
 const policy=createCanonicalSitePolicy({siteUrl:'https://mijie.work',enabled:true});
 for(const req of [request('203.0.113.1','166.111.53.150:4173'),request('127.0.0.1','mijie.work','http'),request('127.0.0.1','www.mijie.work','https')]){
  assert.equal(policy(req,new URL('http://example/?view=info&q=AI')),'https://mijie.work/?view=info&q=AI');
 }
 assert.equal(policy(request('203.0.113.1','mijie.work','https'),new URL('http://example/')),'https://mijie.work/','remote clients cannot spoof the trusted proxy');
});
test('canonical proxy and direct loopback diagnostics remain accessible and redirects cannot leave the configured origin',async()=>{
 const {createCanonicalSitePolicy}=await import('../../server/security/canonical-site.mjs');
 const policy=createCanonicalSitePolicy({siteUrl:'https://mijie.work',enabled:true});
 assert.equal(policy(request('127.0.0.1','mijie.work','https'),new URL('http://mijie.work/?view=info')),null);
 assert.equal(policy(request('127.0.0.1','127.0.0.1:4173'),new URL('http://localhost/api/health')),null);
 assert.equal(policy(request('203.0.113.1','evil.example'),new URL('https://evil.example/path?next=https://evil.example')),'https://mijie.work/path?next=https://evil.example');
 assert.equal(policy(request('203.0.113.1','evil.example'),new URL('http://localhost/api/server/status')),null,'existing server-control authentication must still decide');
 assert.equal(createCanonicalSitePolicy({siteUrl:'',enabled:false})(request('203.0.113.1','localhost'),new URL('http://localhost/')),null);
});

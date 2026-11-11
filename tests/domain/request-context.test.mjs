import test from 'node:test';import assert from 'node:assert/strict';
const policy=await import('../../server/security/request-context.mjs').catch(()=>({}));
const req=(ip,headers={})=>({socket:{remoteAddress:ip},headers});
test('only direct loopback requests may access local server control',()=>{
 assert.equal(typeof policy.isDirectLocalRequest,'function','local control policy missing');
 assert.equal(policy.isDirectLocalRequest(req('127.0.0.1')),true);
 assert.equal(policy.isDirectLocalRequest(req('::ffff:127.0.0.1')),true);
 assert.equal(policy.isDirectLocalRequest(req('203.0.113.10')),false);
 for(const name of ['x-real-ip','x-forwarded-for','x-forwarded-proto','forwarded'])assert.equal(policy.isDirectLocalRequest(req('127.0.0.1',{[name]:'proxy'})),false);
});
test('client IP is trusted only when a loopback proxy supplies a single valid address',()=>{
 assert.equal(typeof policy.clientAddress,'function','proxy client IP policy missing');
 assert.equal(policy.clientAddress(req('127.0.0.1',{'x-real-ip':'203.0.113.10'})),'203.0.113.10');
 assert.equal(policy.clientAddress(req('::1',{'x-real-ip':'2001:db8::2'})),'2001:db8::2');
 assert.equal(policy.clientAddress(req('198.51.100.10',{'x-real-ip':'203.0.113.10'})),'198.51.100.10');
 assert.equal(policy.clientAddress(req('127.0.0.1',{'x-real-ip':'203.0.113.1,203.0.113.2'})),'127.0.0.1');
 assert.equal(policy.clientAddress(req('::ffff:192.0.2.3')),'192.0.2.3');
});

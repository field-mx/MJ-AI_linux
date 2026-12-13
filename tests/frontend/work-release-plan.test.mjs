import test from 'node:test';
import assert from 'node:assert/strict';
import {renderWorkReleasePlan} from '../../src/modules/work-runtime.js';
import {validateSafeHttpsUrl} from '../../server/domain/works.mjs';

const staticZip={hasIndexHtml:true,hasServerScripts:false};
const staticWork={deployMode:['local_package'],runtimeType:'static_web'};

test('release plan requires the trusted static ZIP checks and includes the separate ZIP download',()=>{
 assert.match(renderWorkReleasePlan(staticWork),/上传包含 index\.html 的纯前端 ZIP/);
 for(const packageFile of [{hasIndexHtml:false,hasServerScripts:false},{hasIndexHtml:true,hasServerScripts:true},{hasIndexHtml:true}]){
  const html=renderWorkReleasePlan({...staticWork,packageFile});
  assert.match(html,/静态 ZIP 需包含 index\.html，且不能含服务端文件/);
  assert.doesNotMatch(html,/过审后访客可直接在站内试用/);
 }
 const html=renderWorkReleasePlan({...staticWork,packageFile:staticZip});
 assert.match(html,/过审后访客可直接在站内试用/);
 assert.match(html,/下载源码 ZIP/);
});

test('authors and reviewers see both desktop ZIP and manual HTTPS verification',()=>{
 const work={deployMode:['local_package','online_service'],runtimeType:'other_binary',
  packageFile:{hasIndexHtml:false,hasServerScripts:false},demoUrl:'https://example.com/demo?a=1&b=2'};
 const author=renderWorkReleasePlan(work);
 const review=renderWorkReleasePlan(work,{review:true});
 for(const html of [author,review]){
  assert.match(html,/下载桌面 ZIP/);
  assert.match(html,/待人工打开验证/);
  assert.doesNotMatch(html,/托管排队|站内沙箱/);
 }
 assert.doesNotMatch(author,/<a /);
 assert.match(review,/href="https:\/\/example\.com\/demo\?a=1&amp;b=2" target="_blank" rel="noopener noreferrer"/);

 const staticReview=renderWorkReleasePlan({...work,runtimeType:'static_web',packageFile:staticZip},{review:true});
 assert.match(staticReview,/访客详情优先展示站内沙箱/);
 assert.match(staticReview,/打开链接验收/);
});

test('unsafe review URLs use the same public HTTPS admission policy as submissions',()=>{
 for(const demoUrl of ['javascript:alert(1)','http://example.com','https://localhost','https://127.1',
  'https://[::1]','https://10.0.0.4','https://100.64.0.1','https://sub.example.internal.',
  'https://user:pass@example.com','https://exam\nple.com']){
  assert.throws(()=>validateSafeHttpsUrl(demoUrl));
  const html=renderWorkReleasePlan({deployMode:'online_service',demoUrl},{review:true});
  assert.match(html,/请填写有效的公网 HTTPS 体验链接/);
  assert.doesNotMatch(html,/<a /);
 }
 for(const demoUrl of ['https://example.com','https://1.1.1.1','https://[2606:4700:4700::1111]']){
  assert.ok(validateSafeHttpsUrl(demoUrl));
  assert.match(renderWorkReleasePlan({deployMode:'online_service',demoUrl},{review:true}),/打开链接验收/);
 }
});

test('backend projection distinguishes prospective queue and published hosting',()=>{
 const work={deployMode:['local_package'],runtimeType:'node_backend',packageFile:{}};
 const pending=renderWorkReleasePlan(work,{review:true});
 assert.match(pending,/下载程序 ZIP/);
 assert.match(pending,/过审后进入托管队列/);
 assert.match(pending,/Star Top 10/);
 assert.doesNotMatch(pending,/专用服务器在线/);
 const queued=renderWorkReleasePlan({...work,status:'published',runtimeStatus:'queued_for_sandbox'},{review:true});
 assert.match(queued,/已进入托管队列/);
 const hosted=renderWorkReleasePlan({...work,status:'published',runtimeStatus:'top10_hosted',
  sandboxUrl:'https://runtime.example.com'},{review:true});
 assert.match(hosted,/专用服务器在线/);
 assert.doesNotMatch(hosted,/托管排队/);
});

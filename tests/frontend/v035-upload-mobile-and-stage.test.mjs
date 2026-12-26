import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {renderWorkEditor,mountWorkEditor,handleWorkEditorChange,handleWorkEditorAction,
 handleWorkEditorSubmit,workTimeline} from '../../src/pages/work-editor.js';
import {renderNotificationResults} from '../../src/pages/community-discussion.js';
import {validateNotifications} from '../../src/modules/community-discussion-data.js';
import {detectedRuntime,staticPackageHint} from '../../src/modules/work-runtime.js';
import './v035-stage-fullscreen.mjs';

const web={detectedRuntime:'static_web',id:'pkg',hasIndexHtml:true,hasServerScripts:false,
 sha256:'3'.repeat(64),byteSize:123,fileName:'<tool>.zip'};
const missing={...web,detectedRuntime:'unknown',hasIndexHtml:false,fileName:'other.zip',
 entryHint:'未检测到根目录 index.html，请手动选择程序类型。'};

test('v035 ZIP is visible before any checkbox and mobile covers reserve safe space',async()=>{
 const html=await renderWorkEditor({},{});
 assert.match(html,/data-work-package-panel><fieldset[^>]+data-work-upload="package"/);
 assert.ok(html.indexOf('拖拽上传程序 ZIP')<html.indexOf('name="deployMode"'));
 assert.match(html,/已上传 0 \/ 6 张/);
 const css=readFileSync(new URL('../../src/styles/work-base.css',import.meta.url),'utf8');
 assert.match(css,/\.work-editor-page\{[^}]*padding-bottom:calc\(108px \+ env\(safe-area-inset-bottom, 0px\)\)/);
 assert.match(css,/\.work-editor-thumbs\)\{display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
 assert.equal(detectedRuntime({hasIndexHtml:true,hasServerScripts:false}),'static_web');
 assert.equal(detectedRuntime({hasIndexHtml:true}),'unknown');
 assert.equal(detectedRuntime({...web,detectedRuntime:'unknown'}),'unknown');
});

// Mount the real change/action handlers. Only the DOM controls and network are simulated.
function editor(t,kind='package'){
 const clock=new AbortController();
 const local={checked:false},elements={runtimeType:{value:'none'},type:{value:'skill'},installPrompt:{value:''},
  entryFile:{},installCommand:{},startCommand:{}};
 const controls=new Map(),get=s=>{
  if(!controls.has(s))controls.set(s,{hidden:true,textContent:'',innerHTML:''});
  return controls.get(s);
 };
 const field={dataset:{workUpload:kind},querySelector:get,closest:()=>form};
 const form={dataset:{workFiles:JSON.stringify({package:null,demo:null,cover:[]})},elements,id:'work-editor-form',
  removeAttribute(){},addEventListener(){},querySelectorAll:()=>[],
  querySelector:s=>s.includes('deployMode')?local:s.includes('data-work-upload')?field:get(s)};
 const input={type:'file',form,closest:()=>field,matches:()=>false};
 const upload=(...names)=>{
  input.files=names.map(name=>new File(['abc'],name));
  return handleWorkEditorChange(input,{});
 };
 const click=(action,attrs={})=>handleWorkEditorAction({dataset:{action,...attrs},closest:s=>s==='form'?form:field},{});
 const requests=[],progress=[],status=get('[data-work-upload-status]');
 Object.defineProperty(status,'textContent',{set:v=>progress.push(v),get:()=>progress.at(-1)});
 const originals={FormData:globalThis.FormData,XMLHttpRequest:globalThis.XMLHttpRequest};
 t.after(()=>{clock.abort();Object.assign(globalThis,originals);});
 globalThis.FormData=class{
  getAll(name){return name==='deployMode'&&local.checked?['local_package']:[];}
  get(name){return elements[name]?.value||'';}
  has(){return false;}
 };
 globalThis.XMLHttpRequest=class{
  upload={};
  open(){}
  setRequestHeader(){}
  getResponseHeader(key){return key==='X-Request-Id'?'b382c2c2-a03a-4294-9811-c835010ba089':null;}
  send(file){this.file=file;requests.push(this);}
  abort(){this.onabort();this.onloadend();}
  finish(payload,code=201){
   this.upload.onprogress({loaded:1,total:2,lengthComputable:true});
   this.upload.onload();
   this.status=code;
   this.response=payload;
   this.onload();
   this.onloadend();
  }
 };
 mountWorkEditor({querySelector:s=>s==='#work-editor-form'?form:null},{abort:clock});
 const next=async()=>{await new Promise(resolve=>setImmediate(resolve));assert.ok(requests.length);return requests.shift();};
 return {elements,form,local,get,upload,click,next,progress,preview:get('[data-work-upload-preview]'),plan:get('[data-work-release-plan]')};
}

test('v035 ZIP upload selects app and clears all previous hints before replacement or removal',async t=>{
 const {elements,form,local,get,upload,click,next,progress,preview,plan}=editor(t);
 const started=upload(web.fileName),req=await next();
 assert.equal(req.timeout,120_000);
 req.finish({packageFile:web});await started;
 assert.deepEqual(progress,['正在读取文件…','正在传输 <tool>.zip（0%）…','正在传输 <tool>.zip（50%）…',
  '传输完成，正在服务端检测文件与包结构…','上传并检测完成']);
 assert.equal(elements.type.value,'app');
 assert.equal(elements.runtimeType.value,'static_web');
 assert.equal(local.checked,true);
 for(const html of [plan.innerHTML,preview.innerHTML])assert.ok(html.includes(staticPackageHint));
 assert.match(preview.innerHTML,/&lt;tool&gt;\.zip/);
 const replace=upload(missing.fileName);
 assert.equal(preview.innerHTML,'');
 assert.equal(local.checked,false);
 assert.equal(elements.type.value,'skill');
 assert.equal(elements.runtimeType.value,'none');
 assert.doesNotMatch(plan.innerHTML,/站内试用|下载源码 ZIP/);
 (await next()).finish({packageFile:missing});await replace;
 assert.match(preview.innerHTML,/未检测到根目录 index\.html/);
 assert.doesNotMatch(preview.innerHTML+plan.innerHTML,/站内试用|tool\.zip/);
 const submit=()=>handleWorkEditorSubmit(form,{}, {dataset:{submitMode:'submit'}});
 await submit();assert.match(get('[data-work-editor-status]').textContent,/请选择程序类型/);
 elements.runtimeType.value='static_web';
 await submit();assert.match(get('[data-work-editor-status]').textContent,/根目录含 index\.html/);
 await click('work-remove-file');
 assert.equal(preview.innerHTML,'');
 assert.equal(progress.at(-1),'');
 assert.equal(get('[data-work-editor-status]').textContent,'');
 assert.equal(elements.runtimeType.value,'none');
 assert.equal(local.checked,false);
});

test('v035 keeps an explicit first choice, never a previous package selection',async t=>{
 const {elements,form,local,upload,next,plan,click}=editor(t);
 local.checked=true;
 const choose=async value=>{
  elements.runtimeType.value=value;
  await handleWorkEditorChange({form,name:'runtimeType',value,matches:s=>s.includes('runtimeType')},{});
 };
 await choose('other_binary');
 const first=upload('one.zip');(await next()).finish({packageFile:web});await first;
 assert.equal(elements.runtimeType.value,'other_binary');
 assert.doesNotMatch(plan.innerHTML,/站内试用/);
 await choose('python_backend');
 const second=upload('two.zip');
 assert.equal(elements.runtimeType.value,'none');
 (await next()).finish({packageFile:web});await second;
 assert.equal(elements.runtimeType.value,'static_web');
 await choose('other_binary');
 await click('work-remove-file');
 assert.equal(elements.runtimeType.value,'none');
});

test('v035 backend checklist, prompt preservation, cancellation, retry, request code and overlapping ZIP uploads',async t=>{
 const {elements,get,upload,next,click,progress,preview}=editor(t);
 elements.installPrompt.value='install skill';
 const start=upload('a.zip');await next();await click('work-cancel-upload');await start;
 assert.equal(progress.at(-1),'上传已取消');
 const retry=click('work-retry-upload');(await next()).finish({error:'检测失败'},400);await retry;
 assert.match(progress.at(-1),/检测失败.*b382c2c2/);
 for(const detectedRuntime of ['python_backend','node_backend']){
  const replacement=upload('b.zip');(await next()).finish({packageFile:{...missing,detectedRuntime,entryHint:'填写启动清单'}});await replacement;
  assert.equal(elements.runtimeType.value,detectedRuntime);
  assert.equal(elements.type.value,'skill');
  assert.equal(get('[data-work-manifest]').hidden,false);
 }
 const old=upload('old.zip'),oldReq=await next();
 const fresh=upload('new.zip'),freshReq=await next();
 oldReq.finish({packageFile:web});await old;
 assert.equal(preview.innerHTML,'');
 freshReq.finish({packageFile:missing});await fresh;
 assert.match(preview.innerHTML,/未检测到根目录/);
 assert.doesNotMatch(preview.innerHTML,/站内试用/);
});

test('v035 failed batch retries only unfinished images and transfers the cover on move or removal',async t=>{
 const {get,upload,next,click,preview}=editor(t,'cover');
 const first=upload('one.png','two.png');(await next()).finish({media:{id:'one'}});
 const second=await next();second.ontimeout();second.onloadend();await first;
 const count=get('[data-work-cover-count]');
 assert.equal(count.textContent,'已上传 1 / 6 张');
 const retry=click('work-retry-upload'),last=await next();assert.equal(last.file.name,'two.png');
 last.finish({media:{id:'two'}});await retry;
 const cover=()=>{
  assert.equal(preview.innerHTML.match(/work-cover-badge/g).length,1);
  const firstFigure=preview.innerHTML.split('</figure>')[0];
  assert.match(firstFigure,/work-cover-badge/);
  return firstFigure.match(/data-work-img="([^"]+)"/)[1];
 };
 assert.equal(count.textContent,'已上传 2 / 6 张');
 assert.equal(cover(),'one');
 await click('work-move-image',{id:'two',direction:'-1'});
 assert.equal(cover(),'two');
 await click('work-remove-image',{id:'two'});
 assert.equal(cover(),'one');
 assert.equal(count.textContent,'已上传 1 / 6 张');
});

test('v035 Shanghai review timeline separates submission, approval and rejection, including legacy records',async()=>{
 const createdAt='2026-12-12T17:06:06Z',reviewedAt='2026-12-13T02:48:27Z',updatedAt='2026-12-14T01:02:03Z';
 assert.equal(workTimeline({status:'draft',updatedAt}),'更新于 2026-12-14 09:02');
 assert.equal(workTimeline({status:'pending_review',createdAt,updatedAt}),'提交于 2026-12-13 01:06 · 人工审核中（过审后自动公开并发送站内通知）');
 assert.equal(workTimeline({status:'published',submittedAt:createdAt,approvedAt:createdAt,reviewedAt,updatedAt}),'提交于 2026-12-13 01:06 · 过审于 2026-12-13 10:48');
 assert.equal(workTimeline({status:'published',approvedAt:reviewedAt}),'过审于 2026-12-13 10:48');
 assert.equal(workTimeline({status:'rejected',createdAt,reviewedAt,updatedAt}),'提交于 2026-12-13 01:06 · 退回于 2026-12-13 10:48');
 let args;
 await handleWorkEditorAction({dataset:{action:'work-refresh-owned'}},{navigate:(...a)=>{args=a;}});
 assert.deepEqual(args,[{view:'my-works'},{replace:true,force:true}]);
});

test('v035 work review notifications escape title and reason, using only local routes',()=>{
 const row={id:'n',workId:'wk',workTitle:'<img>',createdAt:'2026-12-12T17:06:06Z',readAt:null,available:true,href:'javascript:alert(1)'};
 const data={items:[{...row,type:'work_approved',workCode:'MJ:2612.00029'},{...row,id:'n2',type:'work_rejected',reason:'<script>'}],
  page:1,pageSize:20,total:2,unreadCount:2,unreadByCategory:{comments:0,likes:0,follows:0,friends:0,works:2}};
 const html=renderNotificationResults(validateNotifications(data),{category:'works'});
 assert.match(html,/作品审核/);
 assert.match(html,/&lt;img&gt;/);
 assert.match(html,/退回原因：&lt;script&gt;/);
 assert.match(html,/view=work&amp;id=MJ%3A2612.00029/);
 assert.match(html,/view=work-edit&amp;id=wk/);
 assert.doesNotMatch(html,/<img>|<script>|javascript:/);
 assert.throws(()=>validateNotifications({...data,items:[{...row,type:'work_rejected'}]}));
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,scryptSync} from 'node:crypto';
import {existsSync,readFileSync,readdirSync} from 'node:fs';
import {request as httpRequest} from 'node:http';
import {join} from 'node:path';
import {Readable} from 'node:stream';
import {startTestServer} from '../helpers/test-server.mjs';
import {makeWorkZip} from '../helpers/work-zip-fixture.mjs';
import {renderWorkSandbox} from '../../src/modules/work-runtime.js';

const MiB=1024*1024;
const password='WorkDemo123!';
const user=(id,extras={})=>({
 id,name:id,email:id+'@example.test',passwordSalt:id,
 passwordHash:scryptSync(password,id,64).toString('hex'),...extras
});
const fixture=(extra={})=>({
 users:[user('author'),user('viewer'),user('admin',{isAdmin:true}),user('demo',{isAdmin:true,isDemo:true})],
 sellers:[],demands:[],rooms:[],messages:[],orders:[],portfolios:[],creatorWorks:[],...extra
});
const baseWork={type:'app',category:'coding',subCategory:'agent',title:'Stage 5 demo',summary:'Isolated test fixture',usedModels:[{company:'OpenAI',model:'GPT-5'}]};
const routes={
 package:'/api/me/works/upload-package',
 media:'/api/me/works/upload-media',
 detail:id=>'/api/public/works/'+encodeURIComponent(id),
 sandbox:id=>'/sandbox/works/'+id+'/index.html',
 review:id=>'/api/admin/works/'+id+'/review',
 runtime:id=>'/api/admin/works/'+id+'/runtime'
};

function req(server,path,{cookie,method='GET',body,bytes,headers={},origin=server.baseUrl}={}){
 return fetch(server.baseUrl+path,{
  method,headers:{...(cookie?{cookie}:{}),...(method==='GET'?{}:{origin}),
   ...(body===undefined?{}:{'content-type':'application/json'}),...headers},
  body:body===undefined?bytes:JSON.stringify(body),
  ...(bytes instanceof Readable?{duplex:'half'}:{})
 });
}

async function login(server,id){
 const res=await req(server,'/api/auth/login',{method:'POST',body:{identifier:id+'@example.test',password}});
 assert.equal(res.status,200);
 return res.headers.getSetCookie().map(cookie=>cookie.split(';')[0]).join('; ');
}

function upload(server,path,cookie,fileName,mimeType,bytes,kind,origin){
 return req(server,path,{cookie,method:'POST',bytes,origin,headers:{
  'content-type':mimeType,'x-file-name':encodeURIComponent(fileName),...(kind?{'x-media-kind':kind}:{})
 }});
}

const zipUpload=(server,cookie,bytes,fileName='stage5-demo.zip')=>upload(server,routes.package,cookie,fileName,'application/zip',bytes);
const create=(server,cookie,body)=>req(server,'/api/me/works',{cookie,method:'POST',body:{...baseWork,...body}});
const review=(server,cookie,id,decision='approve')=>req(server,routes.review(id),{cookie,method:'POST',body:{decision}});
const getWork=async (res,status=200)=>{
 const result=await res.json();
 assert.equal(res.status,status,JSON.stringify(result));
 return result.work;
};
const rawGet=(server,path)=>new Promise((resolve,reject)=>{
 const request=httpRequest(server.baseUrl,{path},res=>{res.resume();resolve(res.statusCode);});
 request.on('error',reject);
 request.end();
});

const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+5xxAAAABJRU5ErkJggg==','base64');
const gif=Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7','base64');
const mp4=Buffer.from('00000018667479706d703432000000006d70343269736f6d','hex');
const webm=Buffer.from('1a45dfa39f4286810142f7810142f2810442f381084282847765626d','hex');

test('upload auth, same-origin, ZIP structure, count, sizes, and transactional disk cleanup',async t=>{
 const server=await startTestServer({businessFixture:fixture()});
 t.after(()=>server.stop());
 const author=await login(server,'author');
 const demo=await login(server,'demo');
 const basic=makeWorkZip([{name:'index.html',data:'Stage 5'}]);
 assert.equal((await zipUpload(server,null,basic)).status,401);
 assert.equal((await zipUpload(server,demo,basic)).status,403);
 assert.equal((await upload(server,routes.package,author,'stage5.zip','application/zip',basic,null,'https://elsewhere.example')).status,403);
 const invalidArchives=[
  Buffer.from('not a ZIP'),
  makeWorkZip([{name:'../stage5-fixture.txt',data:'fixture'}]),
  makeWorkZip([{name:'/stage5-fixture/notes.txt',data:'fixture'}]),
  makeWorkZip([{name:'fixture\\notes.txt',data:'fixture'}]),
  makeWorkZip([{name:'fixture:label/notes.txt',data:'fixture'}]),
  makeWorkZip([{name:'notes.txt',data:'fixture',mode:0o120777}]),
  makeWorkZip([{name:'one.txt',localName:'two.txt',data:'fixture'}]),
  makeWorkZip([{name:'fixture.txt',data:'one'},{name:'FIXTURE.TXT',data:'two'}]),
  makeWorkZip([{name:'fixture',data:'one'},{name:'fixture/notes.txt',data:'two'}]),
  makeWorkZip([{name:'corrupt.txt',data:'fixture',crc:1}]),
  makeWorkZip([{name:'big.txt',data:'fixture',declaredSize:100*MiB+1}]),
  makeWorkZip([{name:'incorrect.txt',data:'fixture'.repeat(1000),declaredSize:2,deflate:true}]),
  makeWorkZip(Array.from({length:201},(_,id)=>({name:id+'.txt'})))
 ];
 for(const bytes of invalidArchives)assert.equal((await zipUpload(server,author,bytes)).status,400);
 const oversizedBody=Readable.from(function*(){
  const chunk=Buffer.alloc(MiB);
  for(let index=0;index<51;index++)yield chunk;
 }());
 assert.equal((await zipUpload(server,author,oversizedBody)).status,413);
 assert.deepEqual(readdirSync(join(server.paths.dir,'work-media')),[]);
 assert.equal(JSON.parse(readFileSync(server.paths.business)).workPackages,undefined);
});

test('work media validates magic and type, stays private until published, and supports video ranges',async t=>{
 const server=await startTestServer({businessFixture:fixture()});
 t.after(()=>server.stop());
 const author=await login(server,'author');
 const viewer=await login(server,'viewer');
 const admin=await login(server,'admin');
 const invalidBytes=Buffer.from('plain fixture text');
 assert.equal((await upload(server,routes.media,author,'clip.mp4','video/mp4',invalidBytes,'demo')).status,400);
 assert.equal((await upload(server,routes.media,author,'cover.png','image/png',invalidBytes,'cover')).status,400);
 assert.equal((await upload(server,routes.media,author,'cover.webp','image/png',png,'cover')).status,400);
 const assets={};
 for(const [key,bytes,mime,kind] of [
  ['clip.mp4',mp4,'video/mp4','demo'],['clip.webm',webm,'video/webm','demo'],
  ['preview.gif',gif,'image/gif','demo'],['cover.png',png,'image/png','cover']
 ]){
  const res=await upload(server,routes.media,author,key,mime,bytes,key==='cover.png'?undefined:kind);
  assert.equal(res.status,201);
  const {media}=await res.json();
  assert.deepEqual(Object.keys(media),['id','url','mimeType','byteSize','kind']);
  assets[key]=media;
  assert.equal((await req(server,media.url)).status,404);
  assert.equal((await req(server,media.url,{cookie:viewer})).status,404);
  assert.equal((await req(server,media.url,{cookie:author})).status,200);
  assert.equal((await req(server,media.url,{cookie:admin})).status,200);
 }
 assert.equal((await create(server,viewer,{demoVideo:assets['clip.mp4']})).status,400);
 assert.equal((await create(server,author,{coverImages:[assets['clip.mp4']]})).status,400);
 const coverImages=[{id:assets['cover.png'].id,url:'https://invalid.example',alt:'Fixture cover'}];
 for(const media of [assets['clip.mp4'],assets['clip.webm'],assets['preview.gif']]){
  const draft=await getWork(await create(server,author,{demoVideo:{...media,mimeType:'text/html',url:'/incorrect',durationHint:'Short clip'},coverImages}),201);
  assert.equal(draft.demoVideo.url,media.url);
  assert.equal(draft.demoVideo.mimeType,media.mimeType);
  assert.equal(draft.coverImages[0].url,assets['cover.png'].url);
  assert.equal((await req(server,media.url)).status,404);
  assert.equal((await req(server,'/api/me/works/'+draft.id+'/submit',{cookie:author,method:'POST',body:{}})).status,200);
  await getWork(await review(server,admin,draft.id));
  assert.equal((await req(server,media.url)).status,200);
  const partial=await req(server,media.url,{headers:{range:'bytes=1-3'}});
  assert.equal(partial.status,206);
  assert.equal(partial.headers.get('content-range'),'bytes 1-3/'+media.byteSize);
  assert.equal(partial.headers.get('x-content-type-options'),'nosniff');
  assert.equal((await partial.arrayBuffer()).byteLength,3);
  const head=await req(server,media.url,{method:'HEAD'});
  assert.equal(head.headers.get('content-length'),String(media.byteSize));
  assert.equal((await head.arrayBuffer()).byteLength,0);
  const unsatisfiable=await req(server,media.url,{headers:{range:'bytes=200000-'}});
  assert.equal(unsatisfiable.status,416);
  assert.equal(unsatisfiable.headers.get('content-range'),'bytes */'+media.byteSize);
 }
 assert.equal((await req(server,assets['cover.png'].url)).status,200);
 assert.match((await req(server,assets['cover.png'].url)).headers.get('cache-control'),/no-store/);
});

test('static review uses stored package metadata, isolates direct assets, and revokes withdrawn revisions',async t=>{
 const server=await startTestServer({businessFixture:fixture()});
 t.after(()=>server.stop());
 const author=await login(server,'author');
 const viewer=await login(server,'viewer');
 const admin=await login(server,'admin');
 const indexHtml='<link rel="stylesheet" href="theme.css"><main>Stage 5</main><form action="form-result.html" method="get"><input name="fixture"><button>Submit</button></form><script type="module" src="main.mjs"></script>';
 const zip=makeWorkZip([
  {name:'site/',mode:0o40755},
  {name:'site/index.html',data:indexHtml,deflate:true,descriptor:true},
  {name:'site/form-result.html',data:'<main>Stage 5 form result</main>'},
  {name:'site/theme.css',data:'main{color:green}'},
  {name:'site/main.mjs',data:"document.querySelector('main').dataset.ready='yes';"},
  {name:'site/build.cfg',data:'skipped'},
  {name:'site/.config.txt',data:'skipped'}
 ]);
 const uploadResponse=await zipUpload(server,author,zip,'演示 package.zip');
 assert.equal(uploadResponse.status,201);
 const {packageFile}=await uploadResponse.json();
 assert.equal(packageFile.fileCount,6);
 assert.equal(packageFile.sha256,createHash('sha256').update(zip).digest('hex'));
 assert.equal(packageFile.hasIndexHtml,true);
 assert.equal(packageFile.hasServerScripts,false);
 assert.equal((await create(server,viewer,{packageFile,submit:true})).status,400);
 const draft=await getWork(await create(server,author,{
  deployMode:['local_package','open_source','online_service'],runtimeType:'static_web',allowDemoEmbed:true,
  packageFile:{id:packageFile.id,hasIndexHtml:false,hasServerScripts:true,sha256:'forged'},
  sandboxUrl:'https://unexpected.example/',runtimeStatus:'top10_hosted',demoUrl:'https://demo.example/',repoUrl:'https://code.example/repo',
  submit:true
 }),201);
 assert.equal(draft.packageFile.sha256,packageFile.sha256);
 assert.equal(draft.runtimeStatus,'none');
 assert.equal(draft.sandboxUrl,'');
 const detail=routes.detail(draft.id);
 assert.equal((await req(server,detail+'/package')).status,404);
 assert.equal((await req(server,detail+'/package',{cookie:author})).status,200);
 assert.equal((await req(server,detail+'/package',{cookie:viewer})).status,404);
 assert.equal((await req(server,routes.sandbox(draft.id),{cookie:admin})).status,404);
 assert.equal((await review(server,viewer,draft.id)).status,403);
 const published=await getWork(await review(server,admin,draft.id));
 assert.equal(published.sandboxUrl,routes.sandbox(draft.id));
 assert.equal(published.runtimeStatus,'static_sandbox');
 const shell=await req(server,published.sandboxUrl);
 assert.equal(shell.status,200);
 assert.deepEqual(Buffer.from(await shell.arrayBuffer()),Buffer.from(indexHtml));
 const csp=shell.headers.get('content-security-policy');
 const directives=csp.split('; ');
 assert.ok(directives.includes('sandbox allow-scripts allow-forms'));
 assert.deepEqual(directives.filter(value=>value.startsWith('script-src ')),["script-src 'unsafe-inline' "+server.baseUrl+'/sandbox/works/'+draft.id+'/']);
 assert.doesNotMatch(csp,/allow-same-origin/);
 assert.ok(directives.includes("connect-src 'none'"));
 assert.ok(directives.includes("object-src 'none'"));
 assert.ok(directives.includes("frame-ancestors 'self'"));
 assert.deepEqual(directives.filter(value=>value.startsWith('form-action ')),['form-action '+server.baseUrl+'/sandbox/works/'+draft.id+'/']);
 assert.equal(shell.headers.get('x-content-type-options'),'nosniff');
 assert.equal(shell.headers.get('x-frame-options'),'SAMEORIGIN');
 assert.equal(shell.headers.get('referrer-policy'),'no-referrer');
 const assetPolicy='public, max-age=300, no-cache, must-revalidate';
 assert.equal(shell.headers.get('cache-control'),assetPolicy+', no-transform');
 const head=await req(server,published.sandboxUrl,{method:'HEAD'});
 assert.equal(head.headers.get('cache-control'),shell.headers.get('cache-control'));
 assert.equal(head.headers.get('content-security-policy'),csp);
 assert.match(renderWorkSandbox(published),/sandbox="allow-scripts allow-forms"/);
 assert.doesNotMatch(renderWorkSandbox(published),/allow-same-origin/);
 const formResult=published.sandboxUrl.replace('index.html','form-result.html')+'?fixture=stage5';
 const resultPage=await req(server,formResult);
 assert.equal(resultPage.headers.get('cache-control'),assetPolicy+', no-transform');
 assert.equal(await resultPage.text(),'<main>Stage 5 form result</main>');
 assert.equal((await req(server,formResult,{method:'POST',body:{fixture:'stage5'}})).status,405);
 const module=await req(server,published.sandboxUrl.replace('index.html','main.mjs'),{headers:{origin:'null'}});
 assert.equal(module.headers.get('cache-control'),assetPolicy);
 assert.equal(module.headers.get('access-control-allow-origin'),'null');
 assert.match(module.headers.get('content-type'),/^text\/javascript/);
 assert.equal((await req(server,published.sandboxUrl.replace('index.html','build.cfg'))).status,404);
 assert.equal((await req(server,published.sandboxUrl.replace('index.html','.config.txt'))).status,404);
 assert.equal(await rawGet(server,'/sandbox/works/'+draft.id+'/../../stage5-fixture.txt'),404);
 assert.equal(await rawGet(server,'/sandbox/works/'+draft.id+'/assets%2F..%2Fstage5-fixture.txt'),404);
 const diskRoot=join(server.paths.dir,'work-sandbox',draft.id,packageFile.id);
 assert.equal(existsSync(join(diskRoot,'index.html')),true);
 assert.equal(existsSync(join(diskRoot,'build.cfg')),false);
 const released=await getWork(await req(server,detail));
 assert.equal(released.allowDemoEmbed,true);
 assert.equal(released.repoUrl,'https://code.example/repo');
 assert.deepEqual(released.packageFile,{id:packageFile.id,fileName:'演示 package.zip',byteSize:zip.length,sha256:packageFile.sha256,hasIndexHtml:true});
 const listing=(await (await req(server,'/api/public/works')).json()).items[0];
 assert.equal(listing.runtimeStatus,'static_sandbox');
 assert.equal(listing.packageFile.sha256,packageFile.sha256);
 assert.equal(listing.runtimeType,'static_web');
 const replacement=await zipUpload(server,author,makeWorkZip([{name:'index.html',data:'New stage 5 revision'}]));
 const replacementPackage=(await replacement.json()).packageFile;
 const pending=await getWork(await req(server,'/api/me/works/'+draft.id,{cookie:author,method:'PUT',body:{packageFile:replacementPackage.id,submit:true}}));
 assert.equal(pending.status,'pending_review');
 assert.equal(pending.runtimeStatus,'none');
 assert.equal((await req(server,published.sandboxUrl)).status,404);
 assert.equal((await req(server,detail+'/package')).status,404);
 assert.equal(existsSync(diskRoot),false);
 const republished=await getWork(await review(server,admin,draft.id));
 assert.equal(republished.currentVersion,2);
 assert.notEqual(republished.fingerprint,published.fingerprint);
 assert.match(await (await req(server,published.sandboxUrl)).text(),/New stage 5 revision/);
 await getWork(await review(server,admin,draft.id,'reject'));
 assert.equal((await req(server,published.sandboxUrl)).status,404);
 assert.equal((await req(server,detail+'/package')).status,404);
 assert.equal((await req(server,detail+'/package',{cookie:author})).status,200);
 assert.equal((await req(server,'/api/me/works/'+draft.id,{cookie:author,method:'DELETE'})).status,200);
 assert.equal((await req(server,detail+'/package',{cookie:author})).status,404);
});

test('backend packages are downloads only and hosted URLs follow live top-10 eligibility',async t=>{
 const competing=Array.from({length:10},(_,index)=>({
  ...baseWork,id:'ranking-fixture-'+index,authorId:'viewer',status:'published',stats:{views:40}
 }));
 const workStars=competing.map(work=>({id:'fixture:'+work.id,userId:'viewer',workId:work.id}));
 const server=await startTestServer({businessFixture:fixture({creatorWorks:competing,workStars})});
 t.after(()=>server.stop());
 const author=await login(server,'author');
 const viewer=await login(server,'viewer');
 const admin=await login(server,'admin');
 const pkgBytes=makeWorkZip([{name:'index.html',data:'Example'},{name:'app.py',data:'# inert fixture'}]);
 const {packageFile}=await (await zipUpload(server,author,pkgBytes)).json();
 const manifest={entryFile:'app.py',startCommand:'python app.py',installCommand:'',envHints:'EXAMPLE_SETTING'};
 assert.equal((await create(server,author,{deployMode:'local_package',runtimeType:'static_web',packageFile:{id:packageFile.id,hasServerScripts:false},submit:true})).status,400);
 const draft=await getWork(await create(server,author,{deployMode:'local_package',runtimeType:'python_backend',packageFile,runtimeManifest:manifest,submit:true}),201);
 const published=await getWork(await review(server,admin,draft.id));
 assert.equal(published.runtimeStatus,'queued_for_sandbox');
 assert.equal(existsSync(join(server.paths.dir,'work-sandbox',draft.id)),false);
 assert.equal((await req(server,routes.sandbox(draft.id))).status,404);
 const detail=routes.detail(draft.id);
 const download=await req(server,detail+'/package');
 assert.equal(download.status,200);
 assert.match(download.headers.get('content-disposition'),/^attachment;/);
 assert.deepEqual(Buffer.from(await download.arrayBuffer()),pkgBytes);
 assert.equal((await req(server,detail+'/package')).status,200);
 assert.equal((await getWork(await req(server,detail))).stats.downloadClicks,1);
 const configure=(cookie,sandboxUrl)=>req(server,routes.runtime(draft.id),{cookie,method:'POST',body:{sandboxUrl}});
 assert.equal((await configure(author,'https://hosting.example/app')).status,403);
 assert.equal((await configure(admin,'http://hosting.example/app')).status,400);
 assert.equal((await configure(admin,'https://localhost./app')).status,400);
 assert.equal((await configure(admin,'https://[::ffff:7f00:1]/app')).status,400);
 assert.equal((await configure(admin,'https://hosting.example/app')).status,409);
 for(const cookie of [admin,viewer])assert.equal((await req(server,'/api/me/works/'+draft.id+'/star',{cookie,method:'POST'})).status,200);
 const hosted=await getWork(await configure(admin,'https://hosting.example/app'));
 assert.equal(hosted.runtimeStatus,'top10_hosted');
 const effective=await getWork(await req(server,detail));
 assert.equal(effective.hostedEligible,true);
 assert.equal(effective.sandboxUrl,'https://hosting.example/app');
 assert.deepEqual(effective.runtimeManifest,manifest);
 assert.equal((await req(server,'/api/me/works/'+draft.id+'/star',{cookie:viewer,method:'DELETE'})).status,200);
 const outOfRank=await getWork(await req(server,detail));
 assert.equal(outOfRank.hostedEligible,false);
 assert.equal(outOfRank.sandboxUrl,'');
 assert.equal(outOfRank.runtimeStatus,'queued_for_sandbox');
 assert.equal((await getWork(await configure(admin,''))).sandboxUrl,'');
});

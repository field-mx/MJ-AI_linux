import test from 'node:test';import assert from 'node:assert/strict';import{mkdtempSync,readFileSync,rmSync,existsSync,unlinkSync}from'node:fs';import{join}from'node:path';import{tmpdir}from'node:os';
import{extractArticleImages,createSourceImageCollector,imageInfo}from'../../server/content/source-images.mjs';
const source={id:'qbitai-rss',name:'量子位',articleHosts:['www.qbitai.com'],articlePaths:['/20'],imageHosts:['i.qbitai.com','www.qbitai.com'],permissionStatus:'approved'};
const article={id:'n',sourceId:source.id,canonicalUrl:'https://www.qbitai.com/2026/10/1.html',displayTitle:'AI 视频新进展'};
const html='<meta property="og:image" content="https://www.qbitai.com/qbitai-logo.png"><article><img src="https://i.qbitai.com/report.png"><img src="http://127.0.0.1/x.png"><img src="https://evil.test/cover.png"></article>';
test('article images exclude publisher logos, arbitrary hosts, executable URLs and images outside the article',()=>{assert.deepEqual(extractArticleImages(html,article.canonicalUrl,source),['https://i.qbitai.com/report.png']);assert.deepEqual(extractArticleImages('<article><img src="https://i.qbitai.com/a.png" onerror="alert(1)"></article><img src="https://i.qbitai.com/related.png">',article.canonicalUrl,source),['https://i.qbitai.com/a.png']);});
test('collector downloads the actual article image, binds it to the exact article and reuses verified cached bytes',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'news-original-'));const bytes=readFileSync(new URL('../../src/assets/portal/source-images/granite-speech-04b703ae111c.png',import.meta.url));let calls=0;
 const collect=createSourceImageCollector({sources:[source],cacheDir:dir,fetchImpl:async url=>{calls++;return String(url)===article.canonicalUrl?new Response(html):new Response(bytes,{headers:{'content-type':'image/png'}});}});
 try{const [n]=await collect([article]);assert.equal(calls,2);assert.equal(n.sourceImage.articleUrl,article.canonicalUrl);assert.equal(n.sourceImage.originalImageUrl,'https://i.qbitai.com/report.png');assert.match(n.sourceImage.src,/^\/api\/public\/news-media\/[a-f0-9]{64}\.png$/);assert.equal(n.sourceImage.rightsStatus,'unverified');assert.deepEqual(readFileSync(join(dir,n.sourceImage.src.split('/').at(-1))),bytes);assert.equal(imageInfo(bytes).width,n.sourceImage.width);await collect([n]);assert.equal(calls,2);unlinkSync(join(dir,n.sourceImage.src.split('/').at(-1)));const [repaired]=await collect([n]);assert.equal(calls,4);assert.ok(existsSync(join(dir,repaired.sourceImage.src.split('/').at(-1))));}finally{rmSync(dir,{recursive:true,force:true});}
});
test('HTML disguised as an image, redirect targets and unavailable article images never produce a card cover',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'news-bad-image-'));
 try{for(const response of [()=>new Response('<script>alert(1)</script>',{headers:{'content-type':'image/png'}}),()=>new Response(null,{status:302,headers:{location:'http://127.0.0.1/private'}})]){const collect=createSourceImageCollector({sources:[source],cacheDir:dir,fetchImpl:async url=>String(url)===article.canonicalUrl?new Response(html):response()});const [n]=await collect([article]);assert.equal(n.sourceImage,undefined);assert.ok(n.imageFetch.checkedAt);}}finally{rmSync(dir,{recursive:true,force:true});}
});

test('WordPress article metadata before the body does not hide its original image',()=>{assert.deepEqual(extractArticleImages('<div class="article"><h1>AI 新闻</h1><div class="article_info">作者</div><p><img src="https://i.qbitai.com/report.jpg"></p></div><div class="content_right"><img src="https://i.qbitai.com/related.jpg"></div>',article.canonicalUrl,source),['https://i.qbitai.com/report.jpg']);});

test('a real source title change rechecks exact image association without waiting for failed-image cooldown',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'news-image-title-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const bytes=readFileSync(new URL('../../src/assets/portal/source-images/granite-speech-04b703ae111c.png',import.meta.url));let calls=0;
 const collect=createSourceImageCollector({sources:[source],cacheDir:dir,fetchImpl:async url=>{calls++;return String(url)===article.canonicalUrl?new Response(html):new Response(bytes);}});
 const [first]=await collect([article]);assert.equal(calls,2);
 const originalTitle='AI 视频后续进展', [updated]=await collect([{...first,originalTitle,displayTitle:originalTitle}]);
 assert.equal(calls,4);assert.equal(updated.sourceImage.originalTitle,originalTitle);assert.equal(updated.sourceImage.articleUrl,article.canonicalUrl);assert.equal(updated.sourceImage.rightsStatus,'unverified');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {startTestServer} from '../helpers/test-server.mjs';

test('12 cards keep their source cover, not the body. Detail retains all blocks',async t=>{
 const news=Array.from({length:12},(_,i)=>{
  const canonicalUrl='https://example.org/news/'+i,displayTitle='示例资讯 '+i,sha256='a'.repeat(64);
  return {id:'item'+i,displayTitle,published:true,sourceId:'news',canonicalUrl,locale:'zh-CN',
    sourceImage:{articleUrl:canonicalUrl,originalTitle:displayTitle,src:'/api/public/news-media/'+sha256+'.png',sha256,
      originalImageUrl:'https://example.org/image.png',width:640,height:480,credit:'example'},
    extracted:{blocks:[{type:'paragraph',text:'正文'.repeat(2000)}]}};
 });
 const server=await startTestServer({contentFixture:{contentSchemaVersion:1,sources:[],news,models:[],priceOffers:[],rankings:[],industries:[],applications:[]}});
 t.after(server.stop);
 const url=server.baseUrl+'/api/public/news';
 const raw=await(await fetch(url+'?limit=12')).text();
 assert.ok(Buffer.byteLength(raw)<=20000);
 const data=JSON.parse(raw);
 assert.equal(data.items.length,12);
 for(const item of data.items){
  assert.equal(item.cover.width,640);
  for(const field of ['body','extracted','sourceImage','imageFetch'])assert.ok(!(field in item));
 }
 const detail=await(await fetch(url+'/item0')).json();
 assert.deepEqual(detail.item.extracted.blocks,news[0].extracted.blocks);
});

test('production health identifies the static build loaded at startup',async t=>{
 const {mkdtempSync,rmSync,writeFileSync}=await import('node:fs');
 const {tmpdir}=await import('node:os');
 const {join}=await import('node:path');
 const staticRoot=mkdtempSync(join(tmpdir(),'mj-build-'));
 t.after(()=>rmSync(staticRoot,{recursive:true,force:true}));
 const buildId='0.50.0-123456789abc',manifest=join(staticRoot,'build-manifest.json');
 writeFileSync(manifest,JSON.stringify({buildId}));
 const server=await startTestServer({production:true,staticRoot});
 t.after(server.stop);
 writeFileSync(manifest,'{}');
 const health=await(await fetch(server.baseUrl+'/api/health')).json();
 assert.deepEqual(health,{ok:true,mode:'production',buildId});
});

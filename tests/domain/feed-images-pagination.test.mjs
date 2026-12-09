import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {searchApplications} from '../../server/domain/application-search.mjs';

const at=Date.parse('2026-11-13T12:00:00Z');
const config=JSON.parse(readFileSync(new URL('../../config/ai-applications.json',import.meta.url)));
const news=(i,image=true)=>{
 const row={id:'news-'+i,sourceId:'fixture',canonicalUrl:'https://example.org/news/'+i,displayTitle:'AI应用报道 '+i,summary:'这是一份来源资料。',publishedAt:new Date(Date.UTC(2026,10,10,i)).toISOString(),published:true};
 if(image){const sha=String(i+1).padStart(64,'0');row.sourceImage={articleUrl:row.canonicalUrl,originalTitle:row.displayTitle,src:'/api/public/news-media/'+sha+'.jpg',sha256:sha,originalImageUrl:'https://images.example.org/'+i+'.jpg',width:800,height:500,credit:'Fixture author',rightsStatus:'unverified'};}
 return row;
};
const snapshot=news=>({sources:[],news,applications:[],industries:[],models:[],rankings:[]});
test('the illustrated feed excludes all applications, including ones sharing an original-report URL',()=>{
 const cases=[{...config.cases[0],id:'pictured-case',canonicalUrl:'https://example.org/news/0'},{...config.cases[0],id:'imageless-case',canonicalUrl:'https://example.org/no-image'}];
 const options={applicationConfig:{...config,cases},now:at};
 const content=snapshot([news(0),news(1,false)]);
 const feed=searchApplications(content,options,{presentation:'feed',limit:'12'});
 assert.equal(feed.total,1);
 assert.equal(feed.meta.sort.effective,'newest');
 assert.equal(feed.meta.coverage.sourceCaseCount,0);
 assert.deepEqual(feed.items.map(({kind,id})=>[kind,id]),[['news','news-0']]);
 assert.equal(feed.items[0].infoMedia.id,'news-0');
 assert.equal(feed.items[0].infoMedia.cover.sourceUrl,'https://images.example.org/0.jpg');
 assert.equal(feed.items[0].infoMedia.cover.kind,'source_image');
 for(const query of [{},{presentation:'text'}]){
  const text=searchApplications(content,options,{...query,limit:'50'});
  assert.equal(text.meta.sort.effective,'relevance');
  for(const id of ['pictured-case','imageless-case','news-1'])assert.ok(text.items.some(item=>item.id===id),id);
 }
 assert.equal(searchApplications(content,options,{presentation:'feed',q:'报道'}).meta.sort.effective,'relevance');
 assert.equal(searchApplications(content,options,{presentation:'section',section:'cases'}).meta.sort.effective,'relevance');
 assert.equal(searchApplications(content,options,{presentation:'feed',sort:'relevance'}).meta.sort.effective,'relevance');
});
test('feed caps a page at twelve while pagination still reaches every eligible report without duplicates',()=>{
 const content=snapshot(Array.from({length:29},(_,i)=>news(i,i>=4)));
 const options={applicationConfig:{cases:[],sources:[]},now:at};
 const first=searchApplications(content,options,{presentation:'feed',limit:'50',page:'1'});
 const second=searchApplications(content,options,{presentation:'feed',limit:'50',page:'2'});
 const last=searchApplications(content,options,{presentation:'feed',limit:'50',page:'3'});
 assert.equal(first.total,25);assert.equal(first.pageSize,12);
 assert.deepEqual([first.items.length,second.items.length,last.items.length],[12,12,1]);
 const items=[...first.items,...second.items,...last.items];
 assert.ok(items.every(item=>item.kind==='news'&&item.infoMedia.id===item.id));
 assert.equal(new Set(items.map(item=>item.groupId)).size,25);
 assert.deepEqual(items.map(item=>item.id),Array.from({length:25},(_,i)=>'news-'+(28-i)));
 assert.ok(items.every((item,i)=>!i||Date.parse(item.publishedAt)<Date.parse(items[i-1].publishedAt)));
});
test('a shared news URL displays the newest eligible report with its own image',()=>{
 const original=news(0),republished=news(1),imageless=news(2,false);
 for(const duplicate of [republished,imageless]){
  duplicate.canonicalUrl=original.canonicalUrl;
  if(duplicate.sourceImage)duplicate.sourceImage.articleUrl=original.canonicalUrl;
 }
 const result=searchApplications(snapshot([original,imageless,republished]),{now:at},{presentation:'feed'});
 assert.equal(result.total,1);
 assert.equal(result.items[0].id,republished.id);
 assert.equal(result.items[0].infoMedia.id,republished.id);
 assert.deepEqual(result.items[0].related.map(item=>item.id),[original.id]);
});

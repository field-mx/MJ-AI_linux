import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {searchApplications} from '../../server/domain/application-search.mjs';

const at=Date.parse('2026-11-13T12:00:00Z');
const config=JSON.parse(readFileSync(new URL('../../config/ai-applications.json',import.meta.url)));
const news=(i,image=true)=>{
 const row={id:'news-'+i,sourceId:'fixture',canonicalUrl:'https://example.org/news/'+i,displayTitle:'AI应用报道 '+i,summary:'这是一份来源资料。',publishedAt:'2026-11-10T00:00:00Z',published:true};
 if(image){const sha=String(i+1).padStart(64,'0');row.sourceImage={articleUrl:row.canonicalUrl,originalTitle:row.displayTitle,src:'/api/public/news-media/'+sha+'.jpg',sha256:sha,originalImageUrl:'https://images.example.org/'+i+'.jpg',width:800,height:500,credit:'Fixture author',rightsStatus:'unverified'};}
 return row;
};
const snapshot=news=>({sources:[],news,applications:[],industries:[],models:[],rankings:[]});
test('feed pagination excludes imageless applications before counting and carries only a matching original-report image',()=>{
 const cases=[{...config.cases[0],id:'pictured-case',canonicalUrl:'https://example.org/news/0'},{...config.cases[0],id:'imageless-case',canonicalUrl:'https://example.org/no-image'}];
 const options={applicationConfig:{...config,cases},now:at};
 const content=snapshot([news(0),news(1,false)]);
 const feed=searchApplications(content,options,{presentation:'feed',limit:'12'});
 assert.equal(feed.total,1);
 assert.equal(feed.items[0].id,'pictured-case');
 assert.equal(feed.items[0].infoMedia.cover.sourceUrl,'https://images.example.org/0.jpg');
 assert.equal(feed.items[0].infoMedia.cover.kind,'source_image');
 const text=searchApplications(content,options,{limit:'50'});
 assert.ok(text.items.some(item=>item.id==='imageless-case'));
 assert.ok(text.items.some(item=>item.id==='news-1'));
});
test('feed caps a page at twelve while pagination still reaches every eligible report without duplicates',()=>{
 const content=snapshot(Array.from({length:29},(_,i)=>news(i,i>=4)));
 const options={applicationConfig:{cases:[],sources:[]},now:at};
 const first=searchApplications(content,options,{presentation:'feed',limit:'50',page:'1'});
 const second=searchApplications(content,options,{presentation:'feed',limit:'50',page:'2'});
 const last=searchApplications(content,options,{presentation:'feed',limit:'50',page:'3'});
 assert.equal(first.total,25);assert.equal(first.pageSize,12);
 assert.deepEqual([first.items.length,second.items.length,last.items.length],[12,12,1]);
 assert.equal(new Set([...first.items,...second.items,...last.items].map(item=>item.id)).size,25);
});

import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync}from 'node:fs';import {presentNews}from '../../server/content/news-media.mjs';
const config=JSON.parse(readFileSync(new URL('../../config/news-presentation.json',import.meta.url),'utf8'));
test('all curated news has an optimized editorial card cover while source photos retain provenance',()=>{
 for(const d of config.drafts){const n=presentNews(d.source,config),cover=n.cardCover||n.cover;assert.match(cover.src,/editorial-v2\/.*\.webp$/);assert.equal(cover.generated,true);assert.equal(cover.kind,'editorial_cover');const b=readFileSync(new URL('../../src/'+cover.src,import.meta.url));assert.equal(b.toString('ascii',8,12),'WEBP');assert.ok(b.length<250000);}
 for(const association of config.sourceImages){const n=presentNews({id:association.newsId,canonicalUrl:association.canonicalUrl,displayTitle:association.originalTitle},config);assert.equal(n.cover.kind,'project_image');assert.ok(n.cover.sourceUrl);assert.notEqual(n.cardCover.src,n.cover.src);}
});
test('new uncatalogued model updates still receive a locally hosted generated cover',()=>{
 const n=presentNews({id:'future',category:'模型动态',displayTitle:'新的编程模型',summary:'编程开发'},config);assert.match(n.cover.src,/editorial-v2\//);assert.equal(n.cover.generated,true);
});

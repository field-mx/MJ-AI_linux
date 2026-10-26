import test from 'node:test';import assert from 'node:assert/strict';
test('news presentation always has a local cover and uses only an exact curated article match',async()=>{const {presentNews}=await import('../../server/content/news-media.mjs');const config={drafts:[{source:{id:'a',canonicalUrl:'https://example.org/a',displayTitle:'Original'},displayTitle:'中文报道',capabilityHeadline:'帮你整理资料',coverAssetId:'cover-a',entityIds:['ai']}],mediaAssets:[{id:'cover-a',src:'assets/portal/default.svg',width:800,height:600},{id:'logo',src:'assets/portal/logos/qwen.svg'}],productEntities:[{id:'ai',name:'AI工具',logoAssetId:'logo'}]};const n=presentNews({id:'a',canonicalUrl:'https://example.org/a',displayTitle:'Original'},config);assert.equal(n.displayTitle,'中文报道');assert.ok(n.cover.src.startsWith('assets/portal/'));assert.equal(n.entities[0].logoUrl,'assets/portal/logos/qwen.svg');assert.notEqual(presentNews({id:'a',canonicalUrl:'https://other.example/a',displayTitle:'Original'},config).displayTitle,'中文报道');assert.equal(presentNews({id:'missing',displayTitle:'Other'},config).cover.src,'assets/portal/default.svg');});
test('RSS image metadata is retained only for trusted HTTPS image hosts',async()=>{const {normalizeFeed}=await import('../../server/content/normalize.mjs');const feed=image=>`<rss><channel><item><title>New AI</title><link>https://huggingface.co/blog/news</link><media:content medium="image" url="${image}"/></item></channel></rss>`;const s={id:'feed'};assert.equal(normalizeFeed(feed('https://huggingface.co/assets/image.png'),s,'2026-10-23').news[0].coverImageUrl,'https://huggingface.co/assets/image.png');assert.equal(normalizeFeed(feed('http://127.0.0.1/private'),s,'2026-10-23').news[0].coverImageUrl,null);});
test('source images require exact article association, local caching and reviewed rights',async()=>{
 const {presentNews}=await import('../../server/content/news-media.mjs');
 const news={id:'a',canonicalUrl:'https://huggingface.co/blog/a',displayTitle:'Original',coverImageUrl:'https://huggingface.co/unknown.png'};
 assert.equal(presentNews(news).cover.kind,'editorial_cover');
 const asset={id:'original',src:'assets/portal/source-images/chart.png',width:1200,height:600,kind:'project_image',rights:{status:'approved',license:'MIT',licenseUrl:'https://example.org/LICENSE',attribution:'Copyright Example',sourceUrl:'https://example.org/chart.png',noticePath:'assets/portal/source-images/LICENSE.txt',reviewedAt:'2026-10-23',sha256:'a'.repeat(64)}};
 const config={sourceImages:[{newsId:'a',canonicalUrl:news.canonicalUrl,originalTitle:'Original',assetId:'original'}],mediaAssets:[asset]};
 assert.equal(presentNews(news,config).cover.kind,'project_image');assert.equal(presentNews(news,config).cover.license,'MIT');assert.equal(presentNews(news,config).cover.credit,'Copyright Example');
 assert.equal(presentNews({...news,canonicalUrl:'https://huggingface.co/blog/other'},config).cover.kind,'editorial_cover');
 for(const status of ['pending','rejected'])assert.equal(presentNews(news,{...config,mediaAssets:[{...asset,rights:{...asset.rights,status}}]}).cover.kind,'editorial_cover');
 assert.equal(presentNews(news,{...config,mediaAssets:[{...asset,src:'https://huggingface.co/image.png'}]}).cover.kind,'editorial_cover');
});
test('registered source assets retain their exact bytes and a complete local license notice',async()=>{
 const {readFileSync}=await import('node:fs');const {createHash}=await import('node:crypto');const config=JSON.parse(readFileSync(new URL('../../config/news-presentation.json',import.meta.url),'utf8'));
 assert.ok(config.sourceImages.length>=4);
 for(const association of config.sourceImages){
  const asset=config.mediaAssets.find(a=>a.id===association.assetId);assert.ok(asset);const bytes=readFileSync(new URL('../../src/'+asset.src,import.meta.url));assert.equal(createHash('sha256').update(bytes).digest('hex'),asset.rights.sha256);
  const notice=readFileSync(new URL('../../src/'+asset.rights.noticePath,import.meta.url),'utf8');assert.ok(notice.includes(asset.rights.sourceUrl));assert.match(notice,/Permission is hereby granted|TERMS AND CONDITIONS FOR USE/);assert.ok(asset.width>0&&asset.height>0);
 }
});

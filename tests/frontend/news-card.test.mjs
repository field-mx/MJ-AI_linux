import test from 'node:test';import assert from 'node:assert/strict';
test('Chinese cards carry capability headline cover and corresponding AI without executable text',async()=>{
 const {renderNewsCard}=await import('../../src/modules/news-card.js');const html=renderNewsCard({id:'n',cover:{src:'assets/portal/source-images/chart.png',kind:'source_image'},locale:'zh-CN',displayTitle:'通义千问更新了图片编辑功能',capabilityHeadline:'帮小店修改商品宣传图',summary:'<script>alert(1)</script>',entities:[{id:'qwen',name:'通义千问',logoUrl:'assets/portal/logos/qwen.svg'}]});assert.ok(html.includes('帮小店修改商品宣传图'));assert.ok(html.includes('data-news-image'));assert.ok(html.includes('qwen.svg'));assert.ok(!html.includes('<script>'));assert.ok(html.includes('entityId=qwen'));assert.equal(renderNewsCard({id:'x',displayTitle:'English'}),'');
});
test('official project images are distinguished from editorial covers and show their credit on detail',async()=>{
 const {newsImage}=await import('../../src/modules/news-card.js');const n={displayTitle:'报道',cover:{src:'assets/portal/source-images/chart.png',kind:'project_image',credit:'Author <img>',sourceUrl:'https://example.org/chart',license:'MIT',licenseUrl:'https://example.org/LICENSE',noticePath:'assets/portal/source-images/LICENSE.txt'}};
 const html=newsImage(n,{detail:true});assert.ok(html.includes('项目原图'));assert.ok(html.includes('Author &lt;img&gt;'));assert.ok(html.includes('https://example.org/chart'));assert.ok(html.includes('MIT'));assert.ok(html.includes('assets/portal/source-images/LICENSE.txt'));
 assert.ok(!newsImage(n).includes('Author &lt;img&gt;'));
});

test('cards never use generated fallback art, even when a legacy cardCover exists',async()=>{const{renderNewsCard}=await import('../../src/modules/news-card.js');const n={id:'x',locale:'zh-CN',cover:{src:'/api/public/news-media/'+ 'a'.repeat(64)+'.jpg',kind:'source_image'},cardCover:{src:'assets/portal/editorial-v2/code.webp',generated:true,kind:'editorial_cover'}};const html=renderNewsCard(n);assert.ok(html.includes(n.cover.src));assert.ok(!html.includes('editorial-v2'));assert.equal(renderNewsCard({...n,cover:n.cardCover}),'');assert.equal(renderNewsCard({id:'x',locale:'zh-CN'}),'');});
test('original details never display fallback art and tutorials retain validated cached source images',async()=>{
 const {newsImage,renderNewsCard}=await import('../../src/modules/news-card.js');const fallback={src:'assets/portal/default.svg',kind:'editorial_cover',generated:true};
 assert.ok(!newsImage({platformAuthored:true,cover:fallback}).includes('<img'));assert.ok(!newsImage({}).includes('<img'));
 const source={id:'tutorial',locale:'zh-CN',contentType:'tutorial',displayTitle:'Tutorial',cover:{src:'/api/public/news-media/'+'b'.repeat(64)+'.jpg',kind:'source_image'}};assert.ok(renderNewsCard(source).includes(source.cover.src));
});

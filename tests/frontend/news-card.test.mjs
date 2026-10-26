import test from 'node:test';import assert from 'node:assert/strict';
test('Chinese cards carry capability headline cover and corresponding AI without executable text',async()=>{
 const {renderNewsCard}=await import('../../src/modules/news-card.js');const html=renderNewsCard({id:'n',locale:'zh-CN',displayTitle:'通义千问更新了图片编辑功能',capabilityHeadline:'帮小店修改商品宣传图',summary:'<script>alert(1)</script>',entities:[{id:'qwen',name:'通义千问',logoUrl:'assets/portal/logos/qwen.svg'}]});assert.ok(html.includes('帮小店修改商品宣传图'));assert.ok(html.includes('data-news-image'));assert.ok(html.includes('qwen.svg'));assert.ok(!html.includes('<script>'));assert.ok(html.includes('entityId=qwen'));assert.equal(renderNewsCard({id:'x',displayTitle:'English'}),'');
});
test('official project images are distinguished from editorial covers and show their credit on detail',async()=>{
 const {newsImage}=await import('../../src/modules/news-card.js');const n={displayTitle:'报道',cover:{src:'assets/portal/source-images/chart.png',kind:'project_image',credit:'Author <img>',sourceUrl:'https://example.org/chart',license:'MIT',licenseUrl:'https://example.org/LICENSE',noticePath:'assets/portal/source-images/LICENSE.txt'}};
 const html=newsImage(n,{detail:true});assert.ok(html.includes('项目原图'));assert.ok(html.includes('Author &lt;img&gt;'));assert.ok(html.includes('https://example.org/chart'));assert.ok(html.includes('MIT'));assert.ok(html.includes('assets/portal/source-images/LICENSE.txt'));
 assert.ok(!newsImage(n).includes('Author &lt;img&gt;'));
});

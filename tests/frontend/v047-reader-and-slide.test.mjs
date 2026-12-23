import {readFileSync} from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {extractArticleFromHtml} from '../../server/content/article-extract.mjs';
import {renderArticle} from '../../src/pages/info.js';
import {renderCommunityPost} from '../../src/pages/community.js';

test('v0.47 model switch uses directional horizontal slide inside overflow-hidden grid',()=>{
 const css=readFileSync(new URL('../../src/styles/discover.css',import.meta.url),'utf8');
 assert.match(css,/\.info-model-panels\{display:grid;align-items:start;overflow:hidden\}/);
 assert.match(css,/translate3d\(-100%,0,0\)/);
 assert.match(css,/translate3d\(100%,0,0\)/);
 assert.match(css,/\.info-model-panel\.is-active\{[^}]*translate3d\(0,0,0\)/);
});

test('v0.47 community post reader adapts landscape/portrait aspect and includes repost button',()=>{
 const post={
  id:'p1',title:'横图测试',body:'正文内容',topic:'ai-usage',topicName:'AI用法',
  publishedAt:'2026-12-01T00:00:00Z',author:{id:'u1',name:'作者'},
  images:[{id:'img1',url:'/api/public/community/images/1',width:1600,height:900}],
  likeCount:3,bookmarkCount:1,commentCount:2
 };
 const html=renderCommunityPost(post,[]);
 assert.match(html,/data-reader-aspect="landscape"/);
 assert.match(html,/data-community-repost="p1"/);
 const portrait=renderCommunityPost({...post,images:[{id:'img2',url:'/api/public/community/images/2',width:900,height:1200}]},[]);
 assert.match(portrait,/data-reader-aspect="portrait"/);
});

test('v0.47 article extractor preserves full structured blocks and reader removes AI-slop',async()=>{
 const sampleHtml=`<article><h2>背景介绍</h2><p>第一段完整正文内容，介绍最新研究突破与实验数据。</p><blockquote>核心引述：该模型在长文本推理上提升了 35%。</blockquote><ul><li>支持 128K 上下文窗口</li><li>开源权重可商用</li></ul><p>第二段完整正文内容，详细说明部署方式与性能评测。</p></article>`;
 const ext=extractArticleFromHtml(sampleHtml);
 assert.equal(ext.version,3);
 assert.ok(ext.blocks.length>=5);
 assert.equal(ext.blocks[0].type,'h2');
 assert.equal(ext.blocks[2].type,'blockquote');
 assert.equal(ext.blocks[3].type,'ul');

 const article={
  id:'n1',displayTitle:'深度长文报道',sourceName:'机器之心',publishedAt:'2026-12-01T00:00:00Z',
  canonicalUrl:'https://example.org/news/1',cover:{src:'assets/portal/source-images/chart.png',width:1200,height:675},
  extracted:ext
 };
 const c={get:async path=>{
  if(path.startsWith('/api/public/news/'))return {item:article,meta:{}};
  if(path.startsWith('/api/public/references'))return {};
  return {likeCount:1,bookmarkCount:0,commentCount:0,comments:[]};
 }};
 const html=await renderArticle({view:'article',id:'n1'},c);
 assert.match(html,/class="article-reader-shell"/);
 assert.match(html,/data-reader-aspect="landscape"/);
 assert.match(html,/转载 · 机器之心/);
 assert.match(html,/原文 ↗/);
 assert.match(html,/第一段完整正文内容，介绍最新研究突破与实验数据。/);
 assert.match(html,/第二段完整正文内容，详细说明部署方式与性能评测。/);
 assert.match(html,/data-article-action="repost"/);
 assert.doesNotMatch(html,/下一步怎么做|AI能帮你做的第一件事|对你的工作有什么启发|AI 简报整理|article-capability/);
});

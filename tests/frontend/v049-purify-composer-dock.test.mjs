import {readFileSync} from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {extractArticleFromHtml} from '../../server/content/article-extract.mjs';
import {renderArticle} from '../../src/pages/info.js';
import {renderCommunityPost} from '../../src/pages/community.js';

test('v0.49 cleans media bylines in extractArticleFromHtml without dropping long body paragraphs',()=>{
 const html=`<article><blockquote>允中 发自 凹非寺 量子位 | 公众号QbitAI</blockquote><p>编辑：张三</p><p>这是一段真实的长文正文，虽然提到了量子位和公众号，但长度足够且描述了完整的技术细节与评测结果。</p><p>第二段真实正文内容，介绍模型推理速度提升与开源生态进展。</p></article>`;
 const ext=extractArticleFromHtml(html);
 const texts=ext.blocks.map(b=>b.text||'').join(' ');
 assert.doesNotMatch(texts,/允中 发自 凹非寺|编辑：张三/);
 assert.match(texts,/这是一段真实的长文正文/);
 assert.match(texts,/第二段真实正文内容/);
});

test('v0.49 article reader removes left-reactions and news-image-credit, uses XHS collapsed/expanded footer',async()=>{
 const article={
  id:'n1',displayTitle:'净化资讯',sourceName:'机器之心',publishedAt:'2026-12-01T00:00:00Z',
  canonicalUrl:'https://example.org/n1',
  cover:{src:'assets/portal/source-images/chart.png',kind:'source_image',credit:'来源',sourceUrl:'https://example.org/c.png',width:1200,height:675},
  extracted:{blocks:[{type:'p',text:'完整正文第一段。'},{type:'p',text:'完整正文第二段。'}]}
 };
 const c={get:async path=>{
  if(path.startsWith('/api/public/news/'))return {item:article,meta:{}};
  if(path.startsWith('/api/public/references'))return {};
  return {likeCount:1,bookmarkCount:0,commentCount:2,comments:[]};
 }};
 const html=await renderArticle({view:'article',id:'n1'},c);
 assert.doesNotMatch(html,/article-left-reactions|news-image-credit|mobile-reader-quick/);
 assert.match(html,/data-composer-footer data-composer-expanded="false"/);
 assert.match(html,/data-composer-trigger/);
 assert.match(html,/data-composer-at/);
 assert.match(html,/data-composer-cancel/);
});

test('v0.49 community post uses unified XHS collapsed/expanded footer without mobileReaderQuick',()=>{
 const html=renderCommunityPost({
  id:'p1',title:'帖子',body:'正文',topic:'ai-usage',topicName:'AI用法',
  publishedAt:'2026-12-01T00:00:00Z',author:{id:'u1',name:'作者'},images:[],
  likeCount:1,bookmarkCount:0,commentCount:0
 },[]);
 assert.doesNotMatch(html,/mobile-reader-quick/);
 assert.match(html,/data-composer-footer data-composer-expanded="false"/);
});

test('v0.49 mobile/tablet <=1024px dock supports Liquid Glass, immersive shrink, circular login and FAB +',()=>{
 const dockCss=readFileSync(new URL('../../src/styles/global-dock.css',import.meta.url),'utf8');
 assert.match(dockCss,/@media \(width <= 1024px\)/);
 assert.match(dockCss,/backdrop-filter:\s*blur\(6px\);/);
 assert.doesNotMatch(dockCss,/saturate\(180%\)/);
 assert.match(dockCss,/body\[data-dock-immersive="1"\] \.global-dock-frame > #global-nav/);
 assert.match(dockCss,/\.mobile-fab-post/);
 const surfacesCss=readFileSync(new URL('../../src/styles/portal-surfaces.css',import.meta.url),'utf8');
 assert.match(surfacesCss,/:not\(\.dock-login\):not\(\.mobile-fab-post\)/);
 const commCss=readFileSync(new URL('../../src/styles/community.css',import.meta.url),'utf8');
 assert.match(commCss,/@media \(width <= 1024px\)\s*\{\s*\.community-stream-write\s*\{\s*display:\s*none;\s*\}/);
});

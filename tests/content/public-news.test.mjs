import test from 'node:test';import assert from 'node:assert/strict';
import {normalizePublicFeed} from '../../server/content/public-news.mjs';
const source={id:'community',name:'社区',articleHosts:['example.org'],articlePaths:['/post/']};
const wrap=rows=>'<rss><channel>'+rows.join('')+'</channel></rss>';
const item=(title,url,desc='')=>`<item><title><![CDATA[${title}]]></title><link>${url}</link><description><![CDATA[${desc}]]></description><dc:creator>作者</dc:creator><pubDate>Tue, 27 Oct 2026 04:00:00 GMT</pubDate></item>`;
test('public AI feeds produce sourced Chinese summaries, practical headlines and stable deduplication',()=>{
 const xml=wrap([item('Claude 编程智能体帮你做网页','https://example.org/post/1?utm_source=rss','<p>AI 可以协助完成编程工作。</p><script>alert(1)</script>'),item('Claude 编程智能体帮你做网页','https://example.org/post/1'),item('秋冬护肤推荐','https://example.org/post/2','更多数码资讯：AI 即将改变未来，但这篇主要介绍护肤用品。'),item('New AI model announced','https://example.org/post/3'),item('GPT 智能助手','https://evil.org/post/4')]);
 const {news}=normalizePublicFeed(xml,source,'2026-10-27T05:00:00Z');assert.equal(news.length,1);const n=news[0];assert.equal(n.canonicalUrl,'https://example.org/post/1');assert.equal(n.publishedAt,'2026-10-27T04:00:00.000Z');assert.equal(n.authorName,'作者');assert.equal(n.locale,'zh-CN');assert.ok(n.capabilityHeadline.includes('代码'));assert.ok(n.summary.includes('编程'));assert.ok(!/script|alert/.test(n.summary));assert.ok(n.entityIds.includes('anthropic'));
 assert.equal(normalizePublicFeed(xml,source,'later').news[0].id,n.id);
});
test('valid feeds without AI items are allowed, but unsafe XML and insecure article URLs are rejected',()=>{
 assert.equal(normalizePublicFeed(wrap([item('生活常识','https://example.org/post/1')]),source,'now').news.length,0);
 assert.equal(normalizePublicFeed(wrap([item('人工智能更新','http://example.org/post/2')]),source,'now').news.length,0);
 assert.throws(()=>normalizePublicFeed('<!DOCTYPE rss SYSTEM "file:///etc/passwd">'+wrap([]),source,'now'),/Invalid/);
 assert.throws(()=>normalizePublicFeed('<rss><item>',source,'now'),/Invalid/);
});

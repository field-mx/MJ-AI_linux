import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {renderInfoFeed} from '../../src/pages/info-feed.js';
import {mountArticleReader} from '../../src/modules/article-reader.js';
const css=name=>readFileSync(new URL('../../src/styles/'+name+'.css',import.meta.url),'utf8');

test('info tools retain the filter form and two circular icon actions only',()=>{
 for(const q of ['','search']){
  const html=renderInfoFeed({items:[],total:0},{q});
  assert.doesNotMatch(html,/info-stream-(?:more|directory|coverage)|收录范围与来源|重新读取资料/);
  assert.match(html,/<summary aria-label="筛选[^"]*" title="筛选"[^>]*><svg/);
  assert.match(html,/id="info-feed-filters"/);
  assert.match(html,/class="info-stream-refresh" aria-label="刷新" title="刷新"[^>]*><svg/);
  assert.equal(html.includes('is-filtered'),Boolean(q));
 }
 assert.match(css('discover'),/\.info-stream-filter>summary,\.info-stream-tools>\.info-stream-refresh\{[^}]*width:36px;height:36px;min-height:0;[^}]*border-radius:50%/);
 assert.match(css('portal-surfaces'),/:not\(\.info-stream-refresh\)/);
});

test('composer has no thick focus outline or resize grip and @ is circular',()=>{
 const styles=css('discussion');
 assert.match(styles,/\.xhs-composer-field textarea \{[^}]*border: 1px solid transparent[^}]*resize: none/);
 assert.match(styles,/\.xhs-composer-field textarea:is\(:focus,:focus-visible\) \{[^}]*outline: none[^}]*box-shadow: none/);
 assert.match(styles,/\.xhs-at-btn \{[^}]*width: 34px;[^}]*height: 34px;[^}]*min-height: 0[^}]*border-radius: 50%/);
});

test('article reactions update synchronously, deduplicate and independently recover',async t=>{
 const buttons=['like','bookmark','comment-like'].map(articleAction=>{
  const attrs=new Map([['aria-pressed','false']]),count={textContent:'2'};
  return {dataset:{articleAction},count,
   getAttribute:name=>attrs.get(name),setAttribute:(key,val)=>attrs.set(key,val),removeAttribute:key=>attrs.delete(key),
   classList:{toggle(){}},querySelector:()=>count,
   closest:selector=>selector==='[data-article-action]'?buttons.find(b=>b.dataset.articleAction===articleAction)
    :selector==='[data-article-comment]'&&articleAction==='comment-like'?{dataset:{articleComment:'c1'}}:null};
 });
 const fields={value:'草稿',addEventListener(){}};
 const form={elements:{body:fields},addEventListener(){}};
 const reader={dataset:{articleAvailable:'true'},ownerDocument:{defaultView:{}},closest:()=>null,
  querySelector:selector=>selector==='[data-article-comment-form]'?form:null,
  querySelectorAll:selector=>selector==='[data-article-action]'?buttons:buttons.filter(b=>selector==='[data-article-action="'+b.dataset.articleAction+'"]'),
  addEventListener(type,fn){if(type==='click')this.click=fn;}};
 const route={id:'n1'},pending=new Map(),alerts=[];
 t.mock.method(globalThis,'fetch',async path=>path==='/api/auth/me'?Response.json({user:{id:'a'}}):new Promise(resolve=>{
  assert.ok(!pending.has(path));
  pending.set(path,resolve);
 }));
 mountArticleReader({querySelector:()=>reader},{route,user:{id:'a'},toast:text=>alerts.push(text)},route,new AbortController().signal);
 for(const target of buttons){
  reader.click({target});reader.click({target});
  assert.equal(target.getAttribute('aria-pressed'),'true');
  assert.equal(Number(target.count.textContent),3);
 }
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(pending.size,3);
 pending.get('/api/me/news/n1/comments/c1/like')(Response.json({liked:true,likeCount:7}));
 pending.get('/api/me/news/n1/bookmark')(Response.json({bookmarked:true,bookmarkCount:5}));
 pending.get('/api/me/news/n1/like')(Response.json({},{status:503}));
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(buttons.map(b=>Number(b.count.textContent)),[2,5,7]);
 assert.deepEqual(buttons.map(b=>b.getAttribute('aria-pressed')),['false','true','true']);
 assert.equal(fields.value,'草稿');
 assert.equal(alerts.length,1);
});

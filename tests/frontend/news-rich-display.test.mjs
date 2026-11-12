import test from 'node:test';import assert from 'node:assert/strict';
import {renderArticle} from '../../src/pages/info.js';
import {selectedArticle} from '../../src/modules/learn-present-stories.js';
import {renderNewsBody} from '../../src/modules/news-body.js';

test('each fixed selection has a real local article route using the shared detail without a nonexistent API record',async()=>{
 for(const kind of ['life','industry','research']){
  const id='learn-selection-'+kind,context={context:'old',get:()=>{throw Error('must not fabricate a news API record');}};
  const html=await renderArticle({view:'article',id},context),article=selectedArticle(id);
  assert.ok(article);assert.match(html,/class="article-main"/);assert.match(html,/<img data-news-cover/);assert.match(html,/阅读原稿/);assert.match(html,/news-original-quote/);assert.match(html,/view=learn&amp;section=present/);assert.ok(html.includes(article.canonicalUrl));assert.equal(context.context,null);assert.doesNotMatch(html,/08:00|8:00/);assert.doesNotMatch(html,/data-action="publish"|data-action="favorite"/);
 }
 assert.equal(selectedArticle('not-selected'),null);
});
test('typed text and source links never execute source markup or arbitrary remote image blocks',()=>{
 const html=renderNewsBody([{type:'heading',text:'<script>bad()</script>'},{type:'quote',text:'<img src=x onerror=bad()>',source:'<script>'},{type:'html',html:'<script>bad()</script>'},{type:'image',cover:{src:'https://foreign.test/private.png',kind:'source_image'}},{type:'image',cover:{src:'assets/portal/source-images/../../secret.png',kind:'source_image'}}]);
 assert.match(html,/&lt;script&gt;/);assert.doesNotMatch(html,/<script>|<img\b|foreign\.test|secret\.png/);
});

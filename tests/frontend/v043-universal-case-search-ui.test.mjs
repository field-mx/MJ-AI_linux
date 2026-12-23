import {readFileSync} from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { renderWorksHub } from '../../src/pages/works-hub.js';
import { dockSearchRoute, searchPlaceholderForScope } from '../../src/modules/global-dock.js';
import { mountCaseSearch,caseLoading } from '../../src/modules/case-search-view.js';
import { easyWriteTool } from '../../src/modules/builtin-tools.js';

test('case search shares routes, keeps local cards first and validates every external target', async()=>{
 const query='手写公式转 LaTeX';
 assert.deepEqual(dockSearchRoute('works','ＭＪ：２６０１．００００１'),{view:'work',id:'MJ:2601.00001'});
 assert.deepEqual(dockSearchRoute('works',query),{view:'works',q:query});
 assert.equal(searchPlaceholderForScope('works'),'描述你想解决的问题，支持自然语言搜全网案例…');
 assert.equal(searchPlaceholderForScope('users'),'搜索用户名');
 assert.equal(searchPlaceholderForScope('news'),'搜索');
 const home=await renderWorksHub({},{get:async()=>({items:[]})});
 assert.doesNotMatch(home,/id="works-hub-q"|data-case-example/);
 assert.doesNotMatch(caseLoading('<script>'),/<script>/);
 const html=await renderWorksHub({category:'office',sub:'doc',type:'skill',q:query},{get:async path=>{
  assert.equal(new URL(path,'https://example.org').pathname,'/api/public/case-search');
  assert.equal(new URL(path,'https://example.org').searchParams.get('q'),query);
  return {keywords:{zhKeywords:['公式'],enKeywords:['LaTeX','latex','ＬＡＴＥＸ']},items:[
   {source:'github',title:'<script>',url:'https://github.com/a/b',homepage:'http://unsafe.test',starsCount:50,license:'MIT',language:'R'},
   {source:'curated',title:'Mathpix',url:'https://mathpix.com'},
   {source:'web',title:'Unsafe',url:'javascript:alert(1)'},
   {source:'huggingface',title:'OCR',url:'https://huggingface.co/spaces/test/ocr',running:true,likes:4},
   {source:'site',kind:'builtin',...easyWriteTool}
  ]};
 }});
 assert.doesNotMatch(html,/id="works-hub-q"|data-case-example/);
 assert.match(html,/data-case-site[\s\S]*work-model-logo[\s\S]*data-case-external/);
 const terms=html.match(/<div class="case-terms">.*?<\/div>/)?.[0];
 assert.match(terms,/>LaTeX<\/span>/);
 assert.doesNotMatch(terms,/>latex<|>ＬＡＴＥＸ</);
 const css=readFileSync(new URL('../../src/styles/works-hub.css',import.meta.url),'utf8');
 assert.match(css,/\.case-scopes button\.works-hub-pill\{border-radius:999px/);
 assert.match(html,/全部（4）/);
 assert.match(html,/开源项目（2）/);
 assert.match(html,/HF 在线可运行/);
 assert.match(html,/data-case-publish/);
 assert.equal(html.match(/target="_blank" rel="noopener noreferrer"/g).length,3);
 assert.doesNotMatch(html,/javascript:|<script>|unsafe.test/);
});

test('changing result scope is local, preserves counts and toggles empty state',()=>{
 const controls=['all','site','open_source','closed_source'].map((caseScope,i)=>({
  dataset:{caseScope,count:String([2,1,1,0][i])},
  addEventListener(_,fn){this.click=fn;},setAttribute(_,v){this.active=v;}
 }));
 const card={dataset:{caseGroup:'open_source'}};
 const local={},external={querySelectorAll:()=>[card]},empty={};
 const nodes={'[data-case-site]':local,'[data-case-external]':external,'[data-case-empty]':empty};
 mountCaseSearch({querySelectorAll:()=>controls,querySelector:key=>nodes[key]});
 controls[1].click();
 assert.ok(external.hidden&&!local.hidden);
 controls[2].click();
 assert.ok(local.hidden&&!external.hidden&&!card.hidden);
 controls[3].click();
 assert.ok(local.hidden&&external.hidden&&!empty.hidden);
 controls[0].click();
 assert.ok(!local.hidden&&!external.hidden&&empty.hidden&&!card.hidden);
 assert.equal(controls[0].active,'true');
});

test('renders github rate-limit notice when degradedSources includes github',async()=>{
 const html=await renderWorksHub({q:'electrolyzer'},{get:async()=>({keywords:{zhKeywords:['电解槽'],enKeywords:['electrolyzer']},items:[],degradedSources:['github']})});
 assert.match(html,/class="case-degraded"[^>]*>开源仓库实时检索暂时触发接口频控，请几十秒后重试。<\/p>/);
});

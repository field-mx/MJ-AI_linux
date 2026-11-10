import test from 'node:test';import assert from 'node:assert/strict';
import {parseApplicationSource} from '../../server/content/application-extract.mjs';

const at='2026-11-10T11:00:00Z',url='https://huggingface.co/blog/fixture/source',title='Fixture research results';
const source=()=>({id:'application-fixture',endpoint:url,canonicalUrl:url,format:'hf-blog',requiredText:['Fixture Lab'],titleIncludes:['Fixture'],verifiedLocator:true,sections:[{level:2,heading:'Method'},{level:2,heading:'Results'}]});
function metadata(patch={}){return{'@type':'SocialMediaPosting','@id':url,url,mainEntityOfPage:url,headline:title,datePublished:'2020-01-01T00:00:00Z',dateModified:'2020-01-02T00:00:00Z',...patch}}
function blog({meta=metadata(),heading=title,method='A public sample is processed with the stated research method.',result='The authors report scoped results and describe their limitations.',prefix='',suffix='',extra='',sections}={}){return`<html><head><title>${heading}</title><link rel="canonical" href="${url}"><meta property="og:url" content="${url}"><script type="application/ld+json">${JSON.stringify(meta)}</script>${extra}</head><body>${prefix}<div class="prose blog-content"><header><h1>${heading}</h1><p>Fixture Lab</p></header>${sections??`<h2>Method</h2><p>${method}</p><h2>Results</h2><p>${result}</p><h2>References</h2><p>Unselected links and discussion.</p>`}</div>${suffix}</body></html>`}
const error=(code,run)=>assert.throws(run,e=>e.code===code);

test('returns only the bounded source contract and preserves actual dates',()=>{
 const result=parseApplicationSource(blog(),source(),at);assert.deepEqual(Object.keys(result).sort(),['publishedAt','sourceExcerpt','sourceTextHash','sourceTitle','sourceUpdatedAt'].sort());assert.equal(result.sourceTitle,title);assert.equal(result.publishedAt,'2020-01-01T00:00:00.000Z');assert.equal(result.sourceUpdatedAt,'2020-01-02T00:00:00.000Z');assert.match(result.sourceTextHash,/^[a-f\d]{64}$/);assert.ok(result.sourceExcerpt.includes('The authors report'));assert.ok(!result.sourceExcerpt.includes('Unselected links'));assert.ok(result.sourceExcerpt.length<=1500);
});

test('normal selected text/title changes work without freezing an old sentence or model version',()=>{
 const first=parseApplicationSource(blog(),source(),at),changed=parseApplicationSource(blog({method:'The authors describe an updated method using a new input format.'}),source(),at);assert.notEqual(changed.sourceTextHash,first.sourceTextHash);
 const updatedTitle='Fixture research version 9';const updated=parseApplicationSource(blog({meta:metadata({headline:updatedTitle}),heading:updatedTitle}),source(),at);assert.equal(updated.sourceTitle,updatedTitle);assert.notEqual(updated.sourceTextHash,first.sourceTextHash);
});

test('repeated whitespace, navigation, likes, comments, scripts and unselected sections do not change the semantic hash',()=>{
 const first=parseApplicationSource(blog(),source(),at);
 const noisy=blog({method:'A public sample is processed\n  with the stated research method.',prefix:'<nav><h2>Method</h2>Different navigation 999 likes</nav>',suffix:'<aside>999 downloads</aside><section id="comments">Changed user comment.</section>',extra:'<script>throw new Error("must never run")</script><style>.new{color:red}</style>'}).replace('Unselected links and discussion.','A changed unselected reference list.');
 assert.deepEqual(parseApplicationSource(noisy,source(),at),first);
 const insideComment=blog().replace('<h2>References</h2>','<section id="comments"><p>A changing user comment is unrelated.</p></section><h2>References</h2>');assert.deepEqual(parseApplicationSource(insideComment,source(),at),first);
});

test('inline markup preserves actual words and tables/code remain private digest input',()=>{
 const first=parseApplicationSource(blog({method:'Use <span>s</span><span>a</span><span>m</span><span>p</span><span>l</span><span>e</span> data &amp; public tables.'}),source(),at);assert.ok(first.sourceExcerpt.includes('sample data & public tables.'));
 const s=source();s.sections=[{level:2,heading:'Method'}];const code='<p>Inputs and method with a bounded code example.</p><pre><code>x &lt; 3 &amp;&amp; y &gt; 1</code></pre><table><tr><th>Value</th><td>0.25</td></tr></table>';
 const a=parseApplicationSource(blog({sections:'<h2>Method</h2>'+code+'<h2>Other</h2>unselected'}),s,at),b=parseApplicationSource(blog({sections:'<h2>Method</h2>'+code.replace('0.25','0.35')+'<h2>Other</h2>unselected'}),s,at);assert.ok(a.sourceExcerpt.includes('x < 3 && y > 1'));assert.notEqual(a.sourceTextHash,b.sourceTextHash);
});

test('excerpt is bounded but changes beyond its truncation still affect full semantic hash',()=>{
 const long='A public method uses representative input data. '.repeat(60),a=parseApplicationSource(blog({method:long,result:'A later result reports value one.'}),source(),at),b=parseApplicationSource(blog({method:long,result:'A later result reports value two.'}),source(),at);assert.equal(a.sourceExcerpt.length,1500);assert.equal(a.sourceExcerpt,b.sourceExcerpt);assert.notEqual(a.sourceTextHash,b.sourceTextHash);
});

test('metadata must be uniquely bound to the same canonical URL and actual article h1',()=>{
 for(const patch of[{url:'https://huggingface.co/blog/other/source'},{'@id':'https://huggingface.co/blog/other/source'},{mainEntityOfPage:'https://huggingface.co/blog/other/source'},{headline:'Another institution headline'}])error('identity_mismatch',()=>parseApplicationSource(blog({meta:metadata(patch)}),source(),at));
 error('unrecognized_format',()=>parseApplicationSource(blog({meta:[metadata(),metadata()]}),source(),at));
 error('identity_mismatch',()=>parseApplicationSource(blog().replace(`<link rel="canonical" href="${url}">`,'<link rel="canonical" href="https://example.org/wrong">'),source(),at));
 error('identity_mismatch',()=>parseApplicationSource(blog(),{...source(),canonicalUrl:'https://example.org/wrong'},at));
});

test('only exact URL-bound structured article dates count, unrelated recommendation dates are ignored',()=>{
 const unrelated=metadata({'@id':'https://huggingface.co/blog/other/post',url:'https://huggingface.co/blog/other/post',datePublished:'2099-01-01',dateModified:'invalid'}),result=parseApplicationSource(blog({meta:{'@graph':[unrelated,metadata()]},suffix:'<time datetime="2099-01-01">Updated tomorrow</time>'}),source(),at);assert.equal(result.sourceUpdatedAt,'2020-01-02T00:00:00.000Z');
 const unknown=parseApplicationSource(blog({meta:metadata({datePublished:null,dateModified:null})}),source(),at);assert.equal(unknown.publishedAt,null);assert.equal(unknown.sourceUpdatedAt,null);
});

test('strict calendar, future, order and type checks happen before missing or ambiguous sections',()=>{
 for(const patch of[{datePublished:'2026-02-30'},{dateModified:'2099-01-01'},{dateModified:'2019-12-31'},{datePublished:2020},{dateModified:{}},{dateModified:'2026-11-09T24:00:00Z'}])error('invalid_date',()=>parseApplicationSource(blog({meta:metadata(patch),sections:'<h2>Unrecognized format</h2>Nothing selected.'}),source(),at));
 error('invalid_date',()=>parseApplicationSource(blog(),source(),'yesterday'));
});

test('missing, empty, duplicate, overlapping or unverified body selectors refuse parsing',()=>{
 const s=source();for(const sections of['<h2>Method</h2><p>Only one selected section exists.</p>','<h2>Method</h2><h2>Results</h2><p>Result text is sufficiently long.</p>','<h2>Method</h2><p>First method text is sufficiently long.</p><h2>Method</h2><p>Second method text is sufficiently long.</p><h2>Results</h2><p>Result text is sufficiently long.</p>'])error('unrecognized_format',()=>parseApplicationSource(blog({sections}),s,at));
 error('unrecognized_format',()=>parseApplicationSource(blog(),{...s,verifiedLocator:false},at));
 error('unrecognized_format',()=>parseApplicationSource(blog(),{...s,sections:[s.sections[0],s.sections[0]]},at));
 error('unrecognized_format',()=>parseApplicationSource(blog({sections:'<h2>Method</h2><p>Parent content sufficiently long.</p><h3>Child</h3><p>Child content sufficiently long.</p>'}),{...s,sections:[s.sections[0],{level:3,heading:'Child'}]},at));
 error('unrecognized_format',()=>parseApplicationSource(blog().replace('</div>','<h2>Method</div>'),s,at));
});

test('sidebars cannot provide selected content or spoof identity through scripts/attributes',()=>{
 error('unrecognized_format',()=>parseApplicationSource(blog({sections:'<aside><h2>Method</h2><p>Sidebar method is not article evidence.</p></aside><h2>Results</h2><p>A real result with sufficiently long text.</p>'}),source(),at));
 const spoofed=blog().replace('<p>Fixture Lab</p>','<p data-label="Fixture Lab">Another publisher</p><script>Fixture Lab</script>');error('identity_mismatch',()=>parseApplicationSource(spoofed,source(),at));
 error('unrecognized_format',()=>parseApplicationSource(blog().replace('</body>','<div class="blog-content"><h2>Method</h2>Duplicate container</div></body>'),source(),at));
});

test('bad input/source/structured JSON types fail conservatively without executing anything',()=>{
 for(const value of[null,{},[],42])error('unrecognized_format',()=>parseApplicationSource(value,source(),at));
 for(const patch of[{requiredText:[{}]},{titleIncludes:[]},{sections:[{level:1,heading:'Method'}]},{format:'unknown'}])error('unrecognized_format',()=>parseApplicationSource(blog(),{...source(),...patch},at));
 error('identity_mismatch',()=>parseApplicationSource(blog(),{...source(),endpoint:'http://example.com/'},at));
 error('unrecognized_format',()=>parseApplicationSource(blog().replace(JSON.stringify(metadata()),'{broken json'),source(),at));
 error('unrecognized_format',()=>parseApplicationSource('<!ENTITY x SYSTEM "file:///private">'+blog(),source(),at));
});

test('model cards have stable repository title, exclude counts and keep dates unknown',()=>{
 const repo='Qwen/Fixture-Image',endpoint='https://huggingface.co/'+repo,s={endpoint,canonicalUrl:endpoint,format:'hf-model-card',repositoryId:repo,requiredText:['Qwen','Fixture-Image'],titleIncludes:['Fixture'],verifiedLocator:true,sections:[{level:2,heading:'Usage'}]};
 const card=count=>`<title>${repo} · Hugging Face</title><link rel="canonical" href="${endpoint}"><h1>Qwen / Fixture-Image Like ${count} Follow 300</h1><div class="model-card-content prose"><h2>Usage</h2><p>Text input is processed into an image in the published example.</p><h2>Feedback</h2><p>Unselected feedback.</p></div><time datetime="2099-01-01">Updated</time><script type="application/ld+json">${JSON.stringify(metadata({url:endpoint,'@id':endpoint,datePublished:'2099-01-01'}))}</script>`;
 const a=parseApplicationSource(card(1),s,at),b=parseApplicationSource(card(900),s,at);assert.equal(a.sourceTitle,repo);assert.equal(a.sourceTextHash,b.sourceTextHash);assert.equal(a.publishedAt,null);assert.equal(a.sourceUpdatedAt,null);
 error('identity_mismatch',()=>parseApplicationSource(card(1),{...s,repositoryId:'Other/Repo'},at));
});

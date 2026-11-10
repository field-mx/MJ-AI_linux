import test from 'node:test';
import assert from 'node:assert/strict';
import {plainSourceText,extractDirectionStatement,directionQuoteTexts} from '../../server/content/direction-extract.mjs';

const at='2026-11-10T08:00:00Z';
const source=(kind,extra={},options={})=>({id:'isolated-direction',companyId:'isolated-company',endpoint:'https://example.com/about',requiredText:['Isolated Company'],verifiedLocator:true,extractor:{kind,...extra},...options});
const html=body=>`<title>Isolated Company — About</title>${body}`;
const rejects=(code,run,proposal)=>assert.throws(run,error=>error.code===code&&(proposal===undefined||Boolean(error.proposalText)===proposal));

test('plain source text decodes entities and removes active content/comments before identity checks',()=>{
  assert.equal(plainSourceText('<style>secret</style><!--private--><p>A &amp; B &#x1F642; &mdash; &#20013;</p><script>hidden</script>'),'A & B 🙂 — 中');
  assert.equal(plainSourceText('Visible<script>unclosed hidden'),'Visible');
  rejects('invalid_input',()=>plainSourceText({}));
  rejects('identity_mismatch',()=>extractDirectionStatement('<title>Foreign Organization</title><!--Isolated Company--><script>Isolated Company</script><h1>Our mission is useful research.</h1>',source('h1'),at),false);
});

test('ordinary goal and model-version changes pass without freezing title or old statement',()=>{
  const s=source('h1',{}, {semanticMarkers:['mission','aim']});
  const first=extractDirectionStatement(html('<h1>Our mission is to support scientific research.</h1>'),s,at);
  const changed=extractDirectionStatement('<title>Isolated Company — Model 9</title><h1>We aim to make research tools more accessible.</h1>',s,at);
  assert.notEqual(first.text,changed.text);
  assert.equal(changed.sourceTitle,'Isolated Company — Model 9');
  assert.equal(changed.sourcePublishedAt,null);assert.equal(changed.sourceUpdatedAt,null);
  rejects('unrecognized_statement',()=>extractDirectionStatement(html('<h1>Our newest commercial pricing details are available.</h1>'),s,at),true);
});

test('only verified locators operate, and malformed identity/source types do not create proposals',()=>{
  rejects('unverified_locator',()=>extractDirectionStatement(html('<h1>Our mission is scientific discovery.</h1>'),source('h1',{}, {verifiedLocator:false}),at),false);
  rejects('unverified_locator',()=>extractDirectionStatement(html('<h1>Our mission is scientific discovery.</h1>'),source('generic-crawl'),at),false);
  rejects('invalid_source',()=>extractDirectionStatement(html('text'),source('h1',{}, {requiredText:[]}),at),false);
  rejects('invalid_input',()=>extractDirectionStatement({},source('h1'),at),false);
  rejects('invalid_input',()=>extractDirectionStatement('<!ENTITY unsafe SYSTEM "file:///private">',source('h1'),at),false);
});

test('mission paragraph permits wrappers but never crosses another heading or section',()=>{
  const s=source('mission-paragraph',{heading:'Our mission'});
  assert.equal(extractDirectionStatement(html('<section><h3>Our mission</h3><div><p>We develop useful systems for public benefit.</p></div></section>'),s,at).text,'We develop useful systems for public benefit.');
  for(const body of[
    '<section><h3>Our mission</h3></section><section><p>Unrelated paragraph from another section.</p></section>',
    '<section><h3>Our mission</h3><section><p>Our mission belongs to a nested unrelated section.</p></section></section>',
    '<section><h3>Our mission</h3><h3>Careers</h3><p>Apply for a role in our company.</p></section>',
    '<section><h3>Our mission</h3><div>Unrelated intervening content</div><p>We develop useful systems for public benefit.</p></section>',
    '<section><h3>Our mission</h3><p>Unclosed selected paragraph</section>',
  ])rejects('statement_missing',()=>extractDirectionStatement(html(body),s,at));
  rejects('ambiguous_statement',()=>extractDirectionStatement(html('<section><h3>Our mission</h3><p>First reliable mission text.</p></section><section><h3>Our mission</h3><p>Second different mission text.</p></section>'),s,at));
});

test('all selected positions are unique rather than choosing the first duplicate',()=>{
  rejects('ambiguous_statement',()=>extractDirectionStatement(html('<h1>First official direction text.</h1><h1>Second official direction text.</h1>'),source('h1'),at),true);
  rejects('statement_missing',()=>extractDirectionStatement(html('<h2>Missing main heading completely.</h2>'),source('h1'),at));
  rejects('unrecognized_statement',()=>extractDirectionStatement(html('<h1>Current pricing and commercial release notes.</h1>'),source('h1'),at),true);
  rejects('ambiguous_statement',()=>extractDirectionStatement(html('<h1>Our mission is responsible development.</h1><h1>Unclosed second heading'),source('h1'),at));
  const card='<div><div class="card-cultural-content-title">Mission</div><div class="card-cultural-content-p1">Enable useful services for everyone.</div></div>';
  assert.equal(extractDirectionStatement(html(card),source('mission-card'),at).text,'Enable useful services for everyone.');
  rejects('ambiguous_statement',()=>extractDirectionStatement(html(card+card),source('mission-card'),at));
  rejects('statement_missing',()=>extractDirectionStatement(html('<div><div class="card-cultural-content-title">Mission</div></div><div class="card-cultural-content-p1">An unrelated value outside the mission card.</div>'),source('mission-card'),at));
});

test('meta clauses exclude model lists and only the first full sentence, without splitting Z.ai',()=>{
  const deep=source('meta-clause',{metaKey:'description',startMarker:'专注于研究',delimiters:['，','。']});
  assert.equal(extractDirectionStatement(html('<meta name="description" content="Isolated Company。专注于研究通用人工智能底层模型与技术，开源 Model-V99。更多产品">'),deep,at).text,'专注于研究通用人工智能底层模型与技术');
  const z=source('meta-clause',{metaKey:'description',firstSentence:true});
  assert.equal(extractDirectionStatement(html('<meta name="description" content="At Z.ai, we develop safe and beneficial AI for humanity. Model 99 is our latest model.">'),z,at).text,'At Z.ai, we develop safe and beneficial AI for humanity.');
  assert.equal(extractDirectionStatement(html('<meta name="description" content="At Z.ai, we develop safe and beneficial AI for humanity. the newest model is a separate announcement.">'),z,at).text,'At Z.ai, we develop safe and beneficial AI for humanity.');
  rejects('ambiguous_statement',()=>extractDirectionStatement(html('<meta name="description" content="First official mission statement."><meta name="description" content="Second official mission statement.">'),z,at),true);
  rejects('statement_missing',()=>extractDirectionStatement(html('<meta name="description" content="No research clause available.">'),deep,at),true);
});

test('explicitly labelled two spans retain mission and vision; duplicates and missing labels reject',()=>{
  const s=source('labelled-spans',{labels:['使命：','愿景：']});
  const valid='<span><span>使命：帮助用户解决复杂的问题</span><br><span>愿景：让技术服务更多的人群</span></span>';
  assert.equal(extractDirectionStatement(html(valid),s,at).text,'使命：帮助用户解决复杂的问题\n愿景：让技术服务更多的人群');
  rejects('ambiguous_statement',()=>extractDirectionStatement(html(valid+'<span>使命：另一份无法确定的使命</span>'),s,at));
  rejects('statement_missing',()=>extractDirectionStatement(html('<span>使命：帮助用户解决复杂的问题</span>'),s,at));
  rejects('invalid_source',()=>extractDirectionStatement(html(valid),source('labelled-spans',{labels:[null]}),at));
});

test('mission section selects its unique configured heading and ignores other sections',()=>{
  const s=source('mission-section',{id:'mission',headingTag:'h2'});
  assert.equal(extractDirectionStatement(html('<section id="mission"><h1>Our Mission</h1><h2>Inspire creativity and enrich life.</h2></section><section><h2>Other unrelated heading</h2></section>'),s,at).text,'Inspire creativity and enrich life.');
  rejects('ambiguous_statement',()=>extractDirectionStatement(html('<section id="mission"><h2>First mission text for everyone.</h2><h2>Another mission text for everyone.</h2></section>'),s,at));
});

test('source title uses actual document title when social title is generic Company',()=>{
  const value=extractDirectionStatement(html('<meta property="og:title" content="Company"><h1>Our mission is useful scientific research.</h1>'),source('h1'),at);
  assert.equal(value.sourceTitle,'Isolated Company — About');
});

test('dates remain unknown unless explicit valid ISO metadata; invalid, conflicting and future values reject',()=>{
  const s=source('h1'),goal='<h1>Our mission is useful scientific research.</h1>';
  const valid=extractDirectionStatement(html(goal+'<meta property="article:published_time" content="2020-02-29"><meta property="article:modified_time" content="2026-11-10T16:00:00+08:00">'),s,at);
  assert.equal(valid.sourcePublishedAt,'2020-02-29T00:00:00.000Z');assert.equal(valid.sourceUpdatedAt,'2026-11-10T08:00:00.000Z');
  for(const date of['2026-02-30','not a date','2026-11-10T08:05:01Z','2026-11-09T24:00:00Z',''])rejects('invalid_date',()=>extractDirectionStatement(html(goal+`<meta property="article:modified_time" content="${date}">`),s,at));
  rejects('invalid_date',()=>extractDirectionStatement(html(goal+'<meta property="article:published_time" content="2026-01-02"><meta property="article:modified_time" content="2026-01-01">'),s,at));
  rejects('invalid_date',()=>extractDirectionStatement(html(goal+'<meta property="article:modified_time" content="2026-01-02"><meta name="datemodified" content="2026-01-01">'),s,at));
  rejects('invalid_date',()=>extractDirectionStatement(html(goal),s,'not a date'));
});

test('proposal text is bounded plain text and never attached to an identity mismatch',()=>{
  const s=source('h1',{}, {semanticMarkers:['mission']});
  try{extractDirectionStatement(html(`<h1>${'Long unrelated content &amp; '.repeat(100)}</h1>`),s,at);assert.fail('Expected rejection')}catch(error){assert.equal(error.code,'unrecognized_statement');assert.ok(error.proposalText.length<=1500);assert.ok(!error.proposalText.includes('<h1>'));}
  rejects('identity_mismatch',()=>extractDirectionStatement('<title>Wrong company</title><h1>Our mission is useful public research.</h1>',s,at),false);
});

test('unrecognized proposals carry only already validated dates; unsafe dates reject before proposal formation',()=>{
 const s=source('h1',{}, {semanticMarkers:['mission']}),body='<h1>An unfamiliar official statement requiring meaning review.</h1>';
 for(const value of['2099-01-01','2026-02-30','not a date'])rejects('invalid_date',()=>extractDirectionStatement(html(body+`<meta property="article:modified_time" content="${value}">`),s,at),false);
 try{extractDirectionStatement(html(body+'<meta property="article:published_time" content="2020-01-01">'),s,at);assert.fail('Expected semantic rejection')}catch(error){assert.equal(error.code,'unrecognized_statement');assert.equal(error.sourceMetadata.sourcePublishedAt,'2020-01-01T00:00:00.000Z');assert.equal(error.sourceMetadata.sourceUpdatedAt,null);}
});

test('static quotes use only visible natural span text and explicitly verified description metadata',()=>{
 const s=source('meta-clause',{metaKey:'description'}),page=html('<meta name="description" content="Research on underlying models and technology."><meta property="og:description" content="Unselected metadata must not count"><script>forbidden script quote</script><div aria-label="forbidden attribute quote"><span>w</span><span>i</span><span>t</span><span>h</span> <span>open</span> <span>models</span></div>');
 const texts=directionQuoteTexts(page,s);assert.ok(texts.some(t=>t.includes('underlying models and technology')));assert.ok(texts.some(t=>t.includes('with open models')));assert.ok(!texts.some(t=>t.includes('forbidden')));assert.ok(!texts.some(t=>t.includes('Unselected metadata')));
 for(const wrong of[source('h1'),source('meta-clause',{metaKey:'keywords'}),source('meta-clause',{metaKey:'description'},{verifiedLocator:false})])assert.ok(!directionQuoteTexts(page,wrong).some(t=>t.includes('underlying models and technology')));
});

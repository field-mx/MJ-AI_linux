import test from 'node:test';import assert from 'node:assert/strict';import {renderCompanyDirections,directionCheckStatus} from '../../src/pages/company-directions.js';import {renderDirectionEditor} from '../../src/pages/direction-editor.js';
test('future company fields distinguish official statements, dated editorial summaries, unknowns and retained outdated summaries',()=>{
 const html=renderCompanyDirections({items:[{id:'a',name:'Company <A>',region:'CN',fields:[{key:'foundingIdea',label:'创办理念',status:'unknown'},{key:'statedGoal',label:'公开目标',status:'supported',editorialSummary:'Older <summary>',curatedAt:'2026-11-10',sourceExcerpt:'Our mission is to <help>',sourceUrl:'https://example.com/',summaryMayBeOutdated:true,needsCheck:true,references:[]}]}],meta:{scope:'global'}});
 assert.match(html,/全球（含国内）/);assert.match(html,/保留未知/);assert.match(html,/编辑概括/);assert.match(html,/官方自述/);assert.match(html,/中文概括对应旧版/);assert.match(html,/Company &lt;A&gt;/);assert.doesNotMatch(html,/Older <summary>/);assert.match(html,/companyId=a/);assert.match(html,/原文发表日期：来源未提供/);
});
test('operator candidates have an actual private processing form and cannot approve absent proposals',async()=>{
 const html=await renderDirectionEditor({},{get:async()=>({revision:4,items:[{id:'one',companyName:'A',fieldKey:'statedGoal',fingerprint:'f',status:'pending',canApprove:true,proposalText:'new source',sourceUrl:'https://example.com/'},{id:'two',companyName:'B',fieldKey:'statedGoal',fingerprint:'g',status:'pending',canApprove:false,proposalText:null}]})});
 assert.equal((html.match(/value="accept"/g)||[]).length,1);assert.equal((html.match(/value="ignore"/g)||[]).length,2);assert.match(html,/confirmMeaning/);assert.match(html,/保留原始发表日期/);assert.match(html,/尚未公开/);
});
test('readers can distinguish source-reading failure from evidence uncertainty without inventing a failure cause for old caches',()=>{
 const check={status:'stale',needsCheck:true,lastAttemptAt:'2026-11-10T00:00:00Z',lastSuccessAt:'2026-11-09T00:00:00Z',lastContentChangeAt:'2026-11-08T00:00:00Z'};
 const show=lastCheckOutcome=>renderCompanyDirections({items:[{id:'a',name:'A',fields:[{key:'statedGoal',label:'Goal',status:'supported',editorialSummary:'Existing summary',sourceExcerpt:'Reliable original',references:[],check:{...check,lastCheckOutcome}}]}],meta:{}});
 const failed=show('fetch_error'),uncertain=show('content_issue');assert.match(failed,/本次未能读取来源/);assert.doesNotMatch(uncertain,/本次未能读取来源/);assert.match(uncertain,/来源内容的证据仍待核对/);for(const html of [failed,uncertain])assert.match(html,/Reliable original/);
 assert.match(directionCheckStatus(check),/最近检查未能完整确认/);assert.doesNotMatch(directionCheckStatus(check),/网络|读取失败|HTTP/);assert.equal(directionCheckStatus({status:'ready',needsCheck:false,lastCheckOutcome:'ready'}),'来源核对成功');
});

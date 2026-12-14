import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createFrontendManifest,stampFrontendHtml} from '../../scripts/frontend-manifest.mjs';

const src=new URL('../../src/',import.meta.url);
const read=path=>readFileSync(new URL(path,src),'utf8');
const portal=read('styles/portal.css').replace(/\/\*[\s\S]*?\*\//g,'');
const feedSelector='body.redesign-active:is([data-view="learn"],[data-view="community"],[data-view="info"],[data-view="works"],[data-view="market"],[data-reader-source="community"],[data-reader-source="info"],[data-reader-source="market"]) #main-content.main';
const layoutRules=[...portal.matchAll(/([^{}]+)\{([^{}]+)\}/g)]
 .filter(([,selector])=>selector.trim()===feedSelector);
const firstRule=layoutRules[0]?.[2];

test('only the unified browse routes and open reader overlays opt into the wider responsive shell',()=>{
 assert.ok(firstRule);
 assert.match(firstRule,/width:\s*100%/);
 assert.match(firstRule,/max-width:\s*none/);
 assert.match(firstRule,/padding-inline:\s*var\(--portal-gutter\)/);
 assert.match(portal,/\.redesign-active \.main\{max-width:1280px/);
 assert.doesNotMatch(portal,/has-floating-actions|#floating-actions|\.quick-toggle/);
 assert.doesNotMatch(portal,/--feed-columns:\s*6/);
});

test('shared counts define responsive breakpoint ranges and all four layouts consume them',()=>{
 assert.match(firstRule,/--feed-columns:\s*2/);
 const breakpoints=[
  ['width < 340px',1],['min-width: 768px',3],
  ['min-width: 1024px',3],['min-width: 1280px',4],['min-width: 1680px',5]
 ];
 for(const [query,count] of breakpoints){
  const marker='@media ('+query+') {';
  const index=portal.indexOf(marker);
  assert.ok(index>=0,marker);
  const rule=portal.slice(index+marker.length,portal.indexOf('}',index+marker.length));
  assert.ok(rule.includes(feedSelector),query);
  assert.match(rule,new RegExp('--feed-columns:\\s*'+count+'\\b'),query);
 }
 assert.match(portal,/--feed-grid-width:\s*min\(var\(--portal-content-max\),\s*100%\)/);
 assert.match(read('styles/task-plaza.css'),/grid-template-columns:repeat\(var\(--feed-columns,5\),minmax\(0,1fr\)\)/);
 const community=read('styles/community.css');
 assert.match(community,/column-count:\s*var\(--feed-columns\)/);
 assert.match(community,/break-inside:\s*avoid/);
 assert.match(community,/@media \(width < 1024px\)[\s\S]*?\.community-topics\{[^}]*flex-wrap:nowrap;overflow-x:auto/);
 assert.match(read('styles/discover.css'),/--info-columns:var\(--feed-columns,3\)/);
 assert.match(read('modules/feed-masonry.js'),/count:'--info-columns'/);
 assert.match(read('styles/works-hub.css'),/grid-template-columns:repeat\(var\(--feed-columns,3\),minmax\(0,1fr\)\)/);
});

test('each changed stylesheet has a release version and receives the generated build fingerprint',()=>{
 const html=read('index.html');
 const sheets=['portal','task-plaza','portal-surfaces','community','discover','works-hub','mobile-reader'];
 const manifest=createFrontendManifest(fileURLToPath(src),'0.17.36');
 const built=stampFrontendHtml(html,manifest);
 for(const sheet of sheets){
  const version=html.match(new RegExp('styles/'+sheet+'\\.css\\?v=(\\d+\\.\\d+\\.\\d+)"'));
  assert.ok(version,sheet);
  assert.ok(built.includes('styles/'+sheet+'.css?v='+manifest.buildId),sheet);
 }
});
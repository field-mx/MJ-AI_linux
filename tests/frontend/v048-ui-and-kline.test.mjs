import {readFileSync} from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {parseYahooChart} from '../../server/content/market-quotes.mjs';
import {learnCapitalPoints} from '../../src/modules/learn-market.js';
import {renderCommunityPost} from '../../src/pages/community.js';
import {startTestServer} from '../helpers/test-server.mjs';

test('v0.48 back-to-top buttons stay strictly circular across portal-surfaces and discover',()=>{
 const surfaces=readFileSync(new URL('../../src/styles/portal-surfaces.css',import.meta.url),'utf8');
 assert.match(surfaces,/:not\(\.info-back-to-top\):not\(\.mobile-back-to-top\)/);
 const discover=readFileSync(new URL('../../src/styles/discover.css',import.meta.url),'utf8');
 assert.match(discover,/\.info-back-to-top\{[^}]*aspect-ratio:1[^}]*border-radius:50%/);
});

test('v0.48 reaction icons use minimalist Xiaohongshu hollow/solid SVGs with #ff2442 and #ffb800',()=>{
 const likeCss=readFileSync(new URL('../../src/styles/like-button.css',import.meta.url),'utf8');
 assert.match(likeCss,/--like-pink:\s*#ff2442/);
 assert.match(likeCss,/\.like-burst \.like-icon::after/);
 const commCss=readFileSync(new URL('../../src/styles/discussion.css',import.meta.url),'utf8');
 assert.match(commCss,/\.community-action-btn\[data-community-bookmark\]\[aria-pressed=true\]\s*\{\s*color:\s*#ffb800/);
 const readerCss=readFileSync(new URL('../../src/styles/community.css',import.meta.url),'utf8');
 assert.match(readerCss,/\.mobile-reader-reaction\[data-reaction-kind="like"\]\[aria-pressed=true\]\s*\{\s*color:\s*#ff2442/);
 const postHtml=renderCommunityPost({
  id:'p1',title:'极简图标',body:'内容',topic:'ai-usage',topicName:'AI用法',
  publishedAt:'2026-12-01T00:00:00Z',author:{id:'u1',name:'作者'},images:[],
  likeCount:2,bookmarkCount:1,commentCount:0
 },[]);
 assert.match(postHtml,/class="xhs-icon xhs-star"/);
 assert.doesNotMatch(postHtml,/>[★☆]<\/span>/);
});

test('v0.48 learn-market chart uses 640x220 wide viewBox, 4 ranges, and removes observation select',()=>{
 const js=readFileSync(new URL('../../src/modules/learn-market.js',import.meta.url),'utf8');
 assert.match(js,/day:'单日',month:'月',year:'年度',all:'全部'/);
 assert.match(js,/viewBox="0 0 \$\{svgW\} \$\{svgH\}"/);
 assert.doesNotMatch(js,/data-capital-observation|查看某天/);
 const css=readFileSync(new URL('../../src/styles/learn-market.css',import.meta.url),'utf8');
 assert.match(css,/grid-template-columns:\s*minmax\(280px,\s*0\.72fr\)\s*minmax\(0,\s*1\.28fr\)/);

 const intraday=learnCapitalPoints([
  {date:'2026-12-22 09:30',price:100},{date:'2026-12-22 09:35',price:102}
 ],'day');
 assert.equal(intraday.length,2);
 assert.equal(intraday[0].date,'2026-12-22 09:30');
});

test('v0.48 parseYahooChart supports day/year/all and chart API whitelists symbols',async t=>{
 const now=Date.parse('2026-12-22T18:00:00Z');
 const base=Math.floor(Date.parse('2026-12-22T14:30:00Z')/1000);
 const payload={chart:{result:[{
  meta:{symbol:'NVDA',regularMarketPrice:135,regularMarketTime:base+600,gmtoffset:-18000,exchangeTimezoneName:'America/New_York',previousClose:130},
  timestamp:[base,base+300,base+600],
  indicators:{quote:[{open:[130,132,134],high:[133,135,136],low:[129,131,133],close:[132,134,135]}]}
 }]}};
 const dayChart=parseYahooChart(payload,'NVDA','day',now);
 assert.equal(dayChart.history.length,3);
 assert.match(dayChart.history[0].date,/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);

 const server=await startTestServer();
 t.after(server.stop);
 const badSymbol=await fetch(server.baseUrl+'/api/public/learn-capital/chart?symbol=evil.com&range=month');
 assert.equal(badSymbol.status,404);
 const badRange=await fetch(server.baseUrl+'/api/public/learn-capital/chart?symbol=nvda&range=century');
 assert.equal(badRange.status,400);
});

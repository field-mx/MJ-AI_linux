import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createCapitalReader, loadCapitalConfig, publicCapital, refreshCapital, validateCapitalConfig} from '../../server/content/learn-capital.mjs';
import {fetchMarketQuote, parseYahooQuote} from '../../server/content/market-quotes.mjs';
import {valuationPolicyHash} from '../../server/domain/valuations.mjs';
import {readLearnCapital} from '../../src/modules/learn-market.js';

const now = Date.parse('2026-11-26T18:00:00.000Z');
const epoch = value => Date.parse(value) / 1000;
const config = loadCapitalConfig();
const nvda = config.symbols.find(row => row.symbol === 'NVDA');
const msft = config.symbols.find(row => row.symbol === 'MSFT');
const cambricon = config.symbols.find(row => row.symbol === '688256.SH');
const json = data => Response.json(data);
function yahoo(symbol, price = 115) {
 return {chart: {result: [{
  meta: {symbol, regularMarketPrice: price, regularMarketTime: epoch('2026-11-26T17:45:00Z'),
   chartPreviousClose: 90, exchangeTimezoneName: 'America/New_York',
   currentTradingPeriod: {regular: {start: epoch('2026-11-26T14:30:00Z'), end: epoch('2026-11-26T21:00:00Z')}}},
  timestamp: ['2026-10-29', '2026-11-02', '2026-11-24', '2026-11-25', '2026-11-26'].map(day => epoch(day + 'T14:30:00Z')),
  indicators: {quote: [{close: [93, 100, null, 110, price]}]},
 }]}};
}

test('capital configuration has exactly the approved US, Hong Kong and mainland tickers', () => {
 assert.equal(validateCapitalConfig(config).symbols.length, 18);
 assert.deepEqual(Object.fromEntries(['us','hk','cn'].map(market => [market, config.symbols.filter(row => row.market === market).length])), {us: 8, hk: 5, cn: 5});
 assert.ok(config.symbols.every(row => row.aliases.length > 0));
 assert.ok(config.ipos.some(row => row.company === 'Cerebras Systems'));
 assert.equal(cambricon.yahooSymbol, '688256.SS');
 assert.equal(config.symbols.find(row => row.symbol === '00700.HK').yahooSymbol, '0700.HK');
 for (const bad of [{market:'other'}, {yahooSymbol:'../bad'}, {aliases:['<script>']}, {companyId:'../bad'}]) {
  assert.throws(() => validateCapitalConfig({symbols: [{...nvda,...bad}], ipos: []}), /Invalid capital configuration/);
 }
});

test('Yahoo chart requests are fixed-host, bounded, and use completed history for previous close', async () => {
 const quote = await fetchMarketQuote(nvda, {now, fetchImpl: (url, options) => {
  assert.equal(url.href, 'https://query1.finance.yahoo.com/v8/finance/chart/NVDA?range=1mo&interval=1d');
  assert.equal(options.redirect, 'error');
  assert.ok(options.signal instanceof AbortSignal);
  return json(yahoo('NVDA'));
 }});
 assert.deepEqual(quote.history, [
  {date: '2026-10-29', price: 93}, {date: '2026-11-02', price: 100}, {date: '2026-11-25', price: 110},
 ]);
 assert.equal(quote.price, 115);
 assert.equal(quote.previousClose, 110);
 assert.ok(Math.abs(quote.changePercent - 100 * (115 - 110) / 110) < 1e-9);
 assert.equal(quote.asOf, '2026-11-26T17:45:00.000Z');
 assert.equal(quote.mode, 'delayed');
 assert.equal(quote.delayMinutes, 15);
 assert.equal(quote.marketStatus, 'open');
 const closed = parseYahooQuote(yahoo('NVDA'), 'NVDA', now + 4 * 3_600_000);
 assert.equal(closed.marketStatus, 'closed');
 assert.deepEqual(closed.history.at(-1), {date: '2026-11-26', price: 115});
 let requests = 0;
 await assert.rejects(fetchMarketQuote(nvda, {now, fetchImpl: () => {
  requests++;
  return new Response('X'.repeat(512 * 1024 + 1));
 }}), /unavailable/);
 assert.equal(requests, 2);
});

test('mainland quote falls back to Eastmoney completed closing prices', async () => {
 const hosts = [];
 const quote = await fetchMarketQuote(cambricon, {
  now: Date.parse('2026-11-26T05:00:00Z'),
  fetchImpl(url) {
   hosts.push(url.hostname);
   if (url.hostname.endsWith('yahoo.com')) return new Response(null, {status: 503});
   assert.equal(url.searchParams.get('secid'), '1.688256');
   return json({data: {code: '688256', klines: ['2026-11-24,90,95','2026-11-25,99,102','2026-11-26,102,110']}});
  },
 });
 assert.deepEqual(hosts, ['query1.finance.yahoo.com','query2.finance.yahoo.com','push2his.eastmoney.com']);
 assert.equal(quote.price, 102);
 assert.equal(quote.previousClose, 95);
 assert.equal(quote.asOf, '2026-11-25T07:00:00.000Z');
 assert.equal(quote.mode, 'eod');
});

test('missing symbols degrade independently and stale cache survives failure under refresh throttling', async t => {
 const directory = mkdtempSync(join(tmpdir(), 'mijie-equity-test-'));
 t.after(() => rmSync(directory, {recursive:true, force:true}));
 const outputPath = join(directory, 'content-store.json');
 writeFileSync(outputPath, 'never write to the shared snapshot\n');
 const localConfig = {symbols: [nvda,msft], ipos: []};
 let time = now, requests = 0, failNvda = false, failMsft = true;
 const refresh = options => refreshCapital({outputPath, config: localConfig, now: () => time, fetchImpl(url) {
  requests++;
  const symbol = url.pathname.split('/').at(-1);
  if (symbol === 'NVDA' ? failNvda : failMsft) return new Response(null,{status:503});
  return json(yahoo(symbol));
 },...options});
 const read = createCapitalReader(outputPath, {config: localConfig, now: () => time});
 assert.equal(read().quotes.status, 'not_connected');
 assert.equal((await refresh()).quoteStatus, 'ready');
 const initial = read().quotes;
 assert.equal(initial.symbols[0].quote.status,'ready');
 assert.equal(initial.symbols[1].quote,undefined);
 const firstRequests = requests;
 time += 60_000;
 failNvda = true;
 failMsft = false;
 assert.equal((await refresh()).quoteStatus,'ready');
 assert.equal(requests, firstRequests);
 assert.equal((await refresh({force:true})).quoteStatus,'stale');
 const updated = read().quotes;
 assert.equal(updated.lastSuccessAt,new Date(time).toISOString());
 const {quote} = updated.symbols[0];
 assert.deepEqual(quote, {...initial.symbols[0].quote,status:'stale'});
 assert.equal(updated.symbols[1].quote.status,'ready');
 assert.equal(readFileSync(outputPath,'utf8'),'never write to the shared snapshot\n');
});

test('related news matches published titles and entities with an explicit public field projection', () => {
 const article = (id,title,day,extra) => ({id,displayTitle:title,publishedAt:day,sourceId:'issuer',rawSnippet:'internal-only',...extra});
 const snapshot = {news: [
  article('older','英伟达工具', '2026-11-19'),
  article('draft','NVIDIA draft', '2026-11-26', {published:false}),
  article('future','NVIDIA preview', '2026-11-27'),
  article('specific','NVDA 硬件新进展', '2026-11-25'),
  article('entity','芯片新发布', '2026-11-24', {entities:[{name:'nvidia'}]}),
  article('irrelevant','infoNVDAx', '2026-11-26'),
 ]};
 const view = publicCapital({symbols:[nvda],ipos:[]},null,{now,snapshot,sourceNames:new Map([['issuer','发行方']])});
 assert.deepEqual(view.quotes.symbols[0].relatedNews, [
  {id:'specific',title:'NVDA 硬件新进展',publishedAt:'2026-11-25',sourceName:'发行方'},
  {id:'entity',title:'芯片新发布',publishedAt:'2026-11-24',sourceName:'发行方'},
 ]);
 assert.ok(!JSON.stringify(view).includes('internal-only'));
});

test('unicorn list uses current valuation policies, official URLs and descending values', () => {
 const source = (companyId, endpoint, usd) => ({
  id:companyId,companyId,name:companyId,kind:'private',endpoint,
  seed:{points:[{date:'2026-11-18',usd,period:'funding-round'}]},
 });
 const openai = source('openai','https://openai.com/example',8e9);
 const other = source('other','https://other.example/example',12e9);
 const valuations = {sources: [
  openai, other, source('bad','javascript:alert(1)',90e9),
  source('anthropic','https://anthropic.com/example',50e9),
  source('removed','https://removed.example/example',40e9),
 ]};
 const snapshot = {valuationSources: [
  {id:'openai',status:'ready',dataPolicyHash:valuationPolicyHash(openai),points:[{date:'2026-11-22',usd:22e9,period:'funding-round'}]},
  {id:'removed',status:'stale',published:false},
 ]};
 const view = publicCapital(config,null,{now,snapshot,valuations});
 assert.deepEqual(view.unicorns, [
  {companyId:'openai',name:'openai',valuationUsd:22e9,date:'2026-11-22',sourceUrl:'https://openai.com/example'},
  {companyId:'other',name:'other',valuationUsd:12e9,date:'2026-11-18',sourceUrl:'https://other.example/example'},
 ]);
});

test('SPA accepts legacy not_connected payload and preserves both ready and stale cache views', () => {
 const legacy = {quotes:{status:'not_connected',symbols:[nvda]},ipos:{status:'pending',items:[]}};
 const initial = readLearnCapital(legacy);
 assert.equal(initial.quotes.symbols[0].quote,null);
 assert.deepEqual(initial.unicorns,[]);
 for (const status of ['ready','stale']) {
  const quote = {...parseYahooQuote(yahoo('NVDA'),'NVDA',now),status};
  const result = readLearnCapital({...legacy,quotes:{status,symbols:[{...nvda,quote}]}});
  assert.equal(result.quotes.status,status);
  assert.equal(result.quotes.symbols[0].quote.status,status);
  assert.equal(result.quotes.symbols[0].quote.history.length,3);
 }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseYahooQuote } from '../../server/content/market-quotes.mjs';
import { loadCapitalConfig, publicCapital } from '../../server/content/learn-capital.mjs';
import { readLearnCapital, learnCapitalPoints } from '../../src/modules/learn-market.js';

const NOW = Date.parse('2026-12-08T18:00:00.000Z');
const epoch = (iso) => Date.parse(iso) / 1000;

test('1. parseYahooQuote extracts OHLC fields when open/high/low are present', () => {
  const payload = {
    chart: {
      result: [{
        meta: {
          symbol: 'NVDA',
          regularMarketPrice: 135,
          regularMarketTime: epoch('2026-12-08T17:45:00Z'),
          chartPreviousClose: 120,
          exchangeTimezoneName: 'America/New_York',
          currentTradingPeriod: { regular: { start: epoch('2026-12-08T14:30:00Z'), end: epoch('2026-12-08T21:00:00Z') } }
        },
        timestamp: ['2026-12-04', '2026-12-05', '2026-12-08'].map((d) => epoch(`${d}T14:30:00Z`)),
        indicators: {
          quote: [{
            open: [122, 128, 130],
            high: [129, 131, 136],
            low: [121, 124, 129],
            close: [127, 125, 135]
          }]
        }
      }]
    }
  };

  const q = parseYahooQuote(payload, 'NVDA', NOW);
  assert.equal(q.history.length, 2);
  assert.deepEqual(q.history[0], { date: '2026-12-04', price: 127, open: 122, high: 129, low: 121, close: 127 });
  assert.deepEqual(q.history[1], { date: '2026-12-05', price: 125, open: 128, high: 131, low: 124, close: 125 });
});

test('2. publicCapital and readLearnCapital preserve OHLC and stay backward compatible with {date, price}', () => {
  const config = loadCapitalConfig();
  const nvda = config.symbols[0];
  const cache = {
    schemaVersion: 1,
    lastCheckedAt: new Date(NOW).toISOString(),
    feeds: [],
    quotes: {
      lastAttemptAt: new Date(NOW).toISOString(),
      rows: [{
        id: nvda.id,
        yahooSymbol: nvda.yahooSymbol,
        lastSuccessAt: new Date(NOW).toISOString(),
        stale: false,
        quote: {
          price: 132,
          previousClose: 125,
          changePercent: 5.6,
          asOf: '2026-12-08T17:45:00.000Z',
          marketStatus: 'closed',
          mode: 'delayed',
          delayMinutes: 15,
          history: [
            { date: '2026-12-04', price: 127, open: 122, high: 129, low: 121, close: 127 },
            { date: '2026-12-05', price: 125 }
          ]
        }
      }]
    }
  };

  const view = publicCapital(config, cache, { now: NOW });
  const parsed = readLearnCapital(view);
  const pts = learnCapitalPoints(parsed.quotes.symbols[0].quote.history, 'month');
  assert.equal(pts.length, 2);
  assert.equal(pts[0].open, 122);
  assert.equal(pts[0].high, 129);
  assert.equal(pts[0].low, 121);
  assert.equal(pts[0].close, 127);
  assert.deepEqual(pts[1], { date: '2026-12-05', price: 125 });
});

test('3. learn-market.js & learn-market.css render candlestick SVG instead of polyline curve', () => {
  const root = join(import.meta.dirname, '../..');
  const js = readFileSync(join(root, 'src/modules/learn-market.js'), 'utf8');
  const css = readFileSync(join(root, 'src/styles/learn-market.css'), 'utf8');
  assert.ok(js.includes('learn-market-candle'));
  assert.ok(js.includes('learn-market-candle-wick'));
  assert.ok(js.includes('learn-market-candle-body'));
  assert.ok(js.includes('data-capital-cursor'));
  assert.ok(!js.includes('learn-market-curve'));
  assert.ok(css.includes('.learn-market-candle[data-candle="rise"]'));
  assert.ok(css.includes('.learn-market-candle[data-candle="fall"]'));
});

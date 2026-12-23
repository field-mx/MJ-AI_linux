const MAX_BODY = 2 * 1024 * 1024;
const DAY = 86_400_000;
const chartCache = new Map();
const chartInFlight = new Map();
const yahooHosts = ['query1.finance.yahoo.com', 'query2.finance.yahoo.com'];
const allowedHosts = new Set([...yahooHosts, 'push2.eastmoney.com', 'push2his.eastmoney.com', 'stooq.com']);
const positive = value => Number.isFinite(value) && value > 0;
export const validYahooSymbol = value => typeof value === 'string' && /^[A-Z0-9][A-Z0-9.-]{0,15}$/.test(value);
const validEpoch = value => Number.isSafeInteger(value) && value > 0 && value < 253_402_300_800;
const validDay = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
 && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
const isoDay = ms => new Date(ms).toISOString().slice(0, 10);

async function marketJson(url, fetchImpl, signal) {
 if (url.protocol !== 'https:' || !allowedHosts.has(url.hostname) || url.port || url.username || url.password) {
  throw Error('Unsupported market data endpoint');
 }
 const timeout = AbortSignal.timeout(8000);
 const response = await fetchImpl(url, {
  redirect: 'error',
  signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  headers: {accept: 'application/json', 'user-agent': 'Mozilla/5.0 (compatible; MijieMarket/1.0; +https://mijie.work/)'},
 });
 if (!response.ok || !response.body || Number(response.headers.get('content-length')) > MAX_BODY) {
  await response.body?.cancel();
  throw Object.assign(Error('Invalid market data response'), {status: response.status});
 }
 const reader = response.body.getReader();
 const chunks = [];
 let size = 0;
 try {
  for (;;) {
   const {value, done} = await reader.read();
   if (done) break;
   size += value.byteLength;
   if (size > MAX_BODY) throw Error('Market data response exceeds size limit');
   chunks.push(value);
  }
 } catch (error) {
  await reader.cancel().catch(() => {});
  throw error;
 } finally {
  reader.releaseLock();
 }
 return JSON.parse(Buffer.concat(chunks, size).toString('utf8'));
}

function tradeDay(epoch, timezone, offset) {
 if (timezone) {
  try {
   const parts = new Intl.DateTimeFormat('en-US', {timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit'}).formatToParts(epoch * 1000);
   const part = type => parts.find(entry => entry.type === type).value;
   return part('year') + '-' + part('month') + '-' + part('day');
  } catch { /* Fall back to the market offset provided by Yahoo. */ }
 }
 return isoDay((epoch + offset) * 1000);
}

function normalizedQuote(price, previousClose, asOf, marketStatus, history, mode = 'delayed') {
 const changePercent = positive(previousClose) ? (price / previousClose - 1) * 100 : null;
 return {price, previousClose: positive(previousClose) ? previousClose : null,
  changePercent: Number.isFinite(changePercent) ? changePercent : null, asOf, marketStatus,
  mode, delayMinutes: mode === 'delayed' ? 15 : null, history};
}

export function parseYahooQuote(payload, symbol, now = Date.now()) {
 const result = payload?.chart?.result?.[0];
 const meta = result?.meta;
 if (!meta || meta.symbol !== symbol || !positive(meta.regularMarketPrice) || !validEpoch(meta.regularMarketTime)
  || meta.regularMarketTime * 1000 > now + 300_000) throw Error('Missing Yahoo market price');
 const quote = result.indicators?.quote?.[0];
 const closes = quote?.close;
 const opens = Array.isArray(quote?.open) ? quote.open : null;
 const highs = Array.isArray(quote?.high) ? quote.high : null;
 const lows = Array.isArray(quote?.low) ? quote.low : null;
 if (!Array.isArray(closes) || !Array.isArray(result.timestamp) || closes.length !== result.timestamp.length
  || closes.length > 60) throw Error('Invalid Yahoo daily history');
 const offset = Number.isInteger(meta.gmtoffset) && Math.abs(meta.gmtoffset) <= 50_400 ? meta.gmtoffset : 0;
 const localDay = epoch => tradeDay(epoch, meta.exchangeTimezoneName, offset);
 const day = localDay(meta.regularMarketTime);
 const regular = meta.currentTradingPeriod?.regular;
 const hasSession = validEpoch(regular?.start) && validEpoch(regular?.end) && regular.start < regular.end;
 const hasOpenBar = hasSession && localDay(regular.start) === day && now < regular.end * 1000;
 const byDate = new Map();
 for (const [index, timestamp] of result.timestamp.entries()) {
  if (!validEpoch(timestamp) || !positive(closes[index])) continue;
  const date = localDay(timestamp);
  if (date <= day && !(date === day && hasOpenBar) && Date.parse(date) >= Date.parse(day) - 33 * DAY) {
   const close = closes[index];
   const open = opens?.[index], high = highs?.[index], low = lows?.[index];
   const hasOhlc = positive(open) && positive(high) && positive(low);
   byDate.set(date, hasOhlc
    ? {date, price: close, open, high: Math.max(high, open, close), low: Math.min(low, open, close), close}
    : {date, price: close});
  }
 }
 const history = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
 if (!history.length) throw Error('Missing Yahoo daily history');
 const previousClose = history.findLast(point => point.date < day)?.price ?? meta.previousClose
  ?? (history.length === 1 && history[0].date === day ? meta.chartPreviousClose : null);
 const marketStatus = hasSession
  ? (now >= regular.start * 1000 && now < regular.end * 1000 ? 'open' : 'closed') : 'unknown';
 return normalizedQuote(meta.regularMarketPrice, previousClose, new Date(meta.regularMarketTime * 1000).toISOString(), marketStatus, history);
}

async function eastmoneyQuote(symbol, fetchImpl, now, signal) {
 const match = /^(\d{6})\.(SS|SZ)$/.exec(symbol);
 if (!match) throw Error('Invalid mainland market symbol');
 const url = new URL('https://push2his.eastmoney.com/api/qt/stock/kline/get');
 url.search = new URLSearchParams({secid: (match[2] === 'SS' ? '1.' : '0.') + match[1],
  fields1: 'f1,f2,f3', fields2: 'f51,f52,f53,f54,f55', klt: '101', fqt: '0',
  beg: isoDay(now - 34 * DAY).replaceAll('-', ''), end: '20500101', lmt: '32'});
 const {data} = await marketJson(url, fetchImpl, signal);
 if (data?.code !== match[1] || !Array.isArray(data.klines) || data.klines.length > 40) throw Error('Invalid Eastmoney daily history');
 const today = isoDay(now + 8 * 3_600_000);
 const byDate = new Map();
 for (const row of data.klines) {
  if (typeof row !== 'string') continue;
  const [date, openRaw, closeRaw, highRaw, lowRaw] = row.split(',');
  const close = Number(closeRaw);
  if (!validDay(date) || date > today || !positive(close)) continue;
  const open = Number(openRaw), high = Number(highRaw), low = Number(lowRaw);
  const hasOhlc = positive(open) && positive(high) && positive(low);
  // Eastmoney exposes the current daily bar during the session. Use only completed sessions.
  if (Date.parse(date + 'T15:00:00+08:00') <= now) {
   byDate.set(date, hasOhlc
    ? {date, price: close, open, high: Math.max(high, open, close), low: Math.min(low, open, close), close}
    : {date, price: close});
  }
 }
 const history = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
 const latest = history.at(-1);
 if (!latest) throw Error('Missing Eastmoney daily price');
 return normalizedQuote(latest.price, history.at(-2)?.price, latest.date + 'T07:00:00.000Z', 'unknown', history, 'eod');
}

function tradeDateTime(epoch, timezone, offset) {
 if (timezone) {
  try {
   const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false
   }).formatToParts(epoch * 1000);
   const part = type => parts.find(entry => entry.type === type).value;
   const hour = part('hour') === '24' ? '00' : part('hour');
   return `${part('year')}-${part('month')}-${part('day')} ${hour}:${part('minute')}`;
  } catch { /* Fall back to offset */ }
 }
 return new Date((epoch + offset) * 1000).toISOString().slice(0, 16).replace('T', ' ');
}

export function parseYahooChart(payload, symbol, range = 'month', now = Date.now()) {
 const result = payload?.chart?.result?.[0];
 const meta = result?.meta;
 if (!meta || meta.symbol !== symbol || !positive(meta.regularMarketPrice) || !validEpoch(meta.regularMarketTime)
  || meta.regularMarketTime * 1000 > now + 300_000) throw Error('Missing Yahoo market price');
 const quote = result.indicators?.quote?.[0];
 const closes = quote?.close;
 const opens = Array.isArray(quote?.open) ? quote.open : null;
 const highs = Array.isArray(quote?.high) ? quote.high : null;
 const lows = Array.isArray(quote?.low) ? quote.low : null;
 if (!Array.isArray(closes) || !Array.isArray(result.timestamp) || closes.length !== result.timestamp.length
  || closes.length > 1200) throw Error('Invalid Yahoo chart history');
 const offset = Number.isInteger(meta.gmtoffset) && Math.abs(meta.gmtoffset) <= 50_400 ? meta.gmtoffset : 0;
 const localDay = epoch => tradeDay(epoch, meta.exchangeTimezoneName, offset);
 const localDateTime = epoch => tradeDateTime(epoch, meta.exchangeTimezoneName, offset);
 const day = localDay(meta.regularMarketTime);
 const byKey = new Map();
 for (const [index, timestamp] of result.timestamp.entries()) {
  if (!validEpoch(timestamp) || !positive(closes[index])) continue;
  const key = range === 'day' ? localDateTime(timestamp) : localDay(timestamp);
  if (range === 'day') {
   if (key.slice(0, 10) > day) continue;
  } else if (key > day) {
   continue;
  }
  const close = closes[index];
  const open = opens?.[index], high = highs?.[index], low = lows?.[index];
  const hasOhlc = positive(open) && positive(high) && positive(low);
  byKey.set(key, hasOhlc
   ? {date: key, price: close, open, high: Math.max(high, open, close), low: Math.min(low, open, close), close}
   : {date: key, price: close});
 }
 let history = [...byKey.values()].sort((a, b) => a.date.localeCompare(b.date));
 if (range === 'day' && history.length) {
  const latestDay = history.at(-1).date.slice(0, 10);
  history = history.filter(p => p.date.slice(0, 10) === latestDay);
 }
 history = history.slice(-400);
 if (!history.length) throw Error('Missing Yahoo chart history');
 const previousClose = meta.previousClose ?? meta.chartPreviousClose ?? null;
 const regular = meta.currentTradingPeriod?.regular;
 const hasSession = validEpoch(regular?.start) && validEpoch(regular?.end) && regular.start < regular.end;
 const marketStatus = hasSession
  ? (now >= regular.start * 1000 && now < regular.end * 1000 ? 'open' : 'closed') : 'unknown';
 return normalizedQuote(meta.regularMarketPrice, previousClose, new Date(meta.regularMarketTime * 1000).toISOString(), marketStatus, history);
}

async function eastmoneyChart(symbol, range, fetchImpl, now, signal) {
 const match = /^(\d{6})\.(SS|SZ)$/.exec(symbol);
 if (!match) throw Error('Invalid mainland market symbol');
 const runKlt = async (klt, lmt) => {
  const url = new URL('https://push2his.eastmoney.com/api/qt/stock/kline/get');
  url.search = new URLSearchParams({
   secid: (match[2] === 'SS' ? '1.' : '0.') + match[1],
   fields1: 'f1,f2,f3', fields2: 'f51,f52,f53,f54,f55', klt: String(klt), fqt: '0',
   beg: '19900101', end: '20500101', lmt: String(lmt)
  });
  const {data} = await marketJson(url, fetchImpl, signal);
  if (data?.code !== match[1] || !Array.isArray(data.klines)) throw Error('Invalid Eastmoney chart history');
  const today = isoDay(now + 8 * 3_600_000);
  const byKey = new Map();
  for (const row of data.klines) {
   if (typeof row !== 'string') continue;
   const [dt, openRaw, closeRaw, highRaw, lowRaw] = row.split(',');
   const close = Number(closeRaw);
   if (!dt || dt.slice(0, 10) > today || !positive(close)) continue;
   if (range !== 'day' && !validDay(dt)) continue;
   const open = Number(openRaw), high = Number(highRaw), low = Number(lowRaw);
   const hasOhlc = positive(open) && positive(high) && positive(low);
   byKey.set(dt, hasOhlc
    ? {date: dt, price: close, open, high: Math.max(high, open, close), low: Math.min(low, open, close), close}
    : {date: dt, price: close});
  }
  let history = [...byKey.values()].sort((a, b) => a.date.localeCompare(b.date));
  if (range === 'day' && history.length) {
   const latestDay = history.at(-1).date.slice(0, 10);
   history = history.filter(p => p.date.slice(0, 10) === latestDay);
  }
  return history.slice(-400);
 };
 let history = range === 'day' ? await runKlt(5, 60)
  : range === 'month' ? await runKlt(101, 32)
  : range === 'year' ? await runKlt(101, 260)
  : await runKlt(103, 400);
 if (range === 'all' && history.length < 24) {
  const weekly = await runKlt(102, 400);
  if (weekly.length > history.length) history = weekly;
 }
 const latest = history.at(-1);
 if (!latest) throw Error('Missing Eastmoney chart history');
 const asOf = latest.date.length > 10 ? new Date().toISOString() : latest.date + 'T07:00:00.000Z';
 return normalizedQuote(latest.price, history.at(-2)?.price, asOf, 'unknown', history, 'eod');
}

export async function fetchMarketChart(row, range = 'month', {fetchImpl = fetch, now = Date.now(), signal, rateLimitedHosts} = {}) {
 if (!validYahooSymbol(row?.yahooSymbol)) throw Error('Invalid market symbol');
 if (!['day', 'month', 'year', 'all'].includes(range)) throw Error('Invalid chart range');
 const key = `${row.yahooSymbol}:${range}`;
 const ttl = range === 'day' ? 5 * 60_000 : 60 * 60_000;
 const cached = chartCache.get(key);
 if (cached && now - cached.cachedAt < ttl) return cached.value;

 let pending = chartInFlight.get(key);
 if (!pending) {
  pending = (async () => {
   const querySets = range === 'day' ? [{range: '1d', interval: '5m'}, {range: '5d', interval: '15m'}]
    : range === 'month' ? [{range: '1mo', interval: '1d'}]
    : range === 'year' ? [{range: '1y', interval: '1d'}]
    : [{range: 'max', interval: '1mo'}, {range: 'max', interval: '1wk'}];
   for (const params of querySets) {
    for (const hostname of yahooHosts) {
     signal?.throwIfAborted();
     if (rateLimitedHosts?.has(hostname)) continue;
     const url = new URL('/v8/finance/chart/' + row.yahooSymbol, 'https://' + hostname);
     url.search = new URLSearchParams(params);
     try {
      const parsed = parseYahooChart(await marketJson(url, fetchImpl, signal), row.yahooSymbol, range, now);
      if (range === 'all' && params.interval === '1mo' && parsed.history.length < 24) break;
      return {status: 'ready', ...parsed};
     } catch (error) {
      if (error.status === 429) rateLimitedHosts?.add(hostname);
     }
    }
   }
   signal?.throwIfAborted();
   if (row.market === 'cn') return {status: 'ready', ...(await eastmoneyChart(row.yahooSymbol, range, fetchImpl, now, signal))};
   throw Error('Market chart unavailable');
  })().then(value => {
   if (chartCache.size >= 200) chartCache.delete(chartCache.keys().next().value);
   chartCache.set(key, {cachedAt: now, value});
   return value;
  }).finally(() => chartInFlight.delete(key));
  chartInFlight.set(key, pending);
 }
 return pending;
}

export async function fetchMarketQuote(row, {fetchImpl = fetch, now = Date.now(), signal, rateLimitedHosts} = {}) {
 if (!validYahooSymbol(row.yahooSymbol)) throw Error('Invalid market symbol');
 for (const hostname of yahooHosts) {
  signal?.throwIfAborted();
  if (rateLimitedHosts?.has(hostname)) continue;
  const url = new URL('/v8/finance/chart/' + row.yahooSymbol, 'https://' + hostname);
  url.search = new URLSearchParams({range: '1mo', interval: '1d'});
  try {
   return parseYahooQuote(await marketJson(url, fetchImpl, signal), row.yahooSymbol, now);
  } catch (error) {
   if (error.status === 429) rateLimitedHosts?.add(hostname);
  }
 }
 signal?.throwIfAborted();
 if (row.market === 'cn') return eastmoneyQuote(row.yahooSymbol, fetchImpl, now, signal);
 throw Error('Market price unavailable');
}

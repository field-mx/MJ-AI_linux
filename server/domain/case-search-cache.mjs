import { DatabaseSync } from 'node:sqlite';
import { isIP } from 'node:net';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { searchDataDir } from './admin-runtime-config.mjs';
import { invalid } from './task-category.mjs';

const DAY = 86400000;
const dayOf = ms => new Date(ms + 8 * 3600000).toISOString().slice(0,10);

export function createSearchCache(path = join(searchDataDir(),'case-search-cache.sqlite')) {
  mkdirSync(dirname(path), {recursive:true});
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA journal_mode=WAL;
    PRAGMA busy_timeout=1500;
    CREATE TABLE IF NOT EXISTS search_cache(key TEXT PRIMARY KEY, value TEXT NOT NULL, expires INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS expiry ON search_cache(expires);
    CREATE TABLE IF NOT EXISTS llm_daily_usage(day TEXT PRIMARY KEY, count INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS search_daily_stats(day TEXT PRIMARY KEY, total_queries INTEGER NOT NULL, cache_hits INTEGER NOT NULL, llm_calls INTEGER NOT NULL);
    CREATE TRIGGER IF NOT EXISTS record_first AFTER INSERT ON llm_daily_usage BEGIN
      INSERT INTO search_daily_stats VALUES(new.day,0,0,1) ON CONFLICT(day) DO UPDATE SET llm_calls=llm_calls+1;
    END;
    CREATE TRIGGER IF NOT EXISTS record_next AFTER UPDATE ON llm_daily_usage BEGIN
      UPDATE search_daily_stats SET llm_calls=llm_calls+1 WHERE day=new.day;
    END;
  `);
  const lookup = db.prepare('SELECT value FROM search_cache WHERE key=? AND expires>?');
  const put = db.prepare('INSERT OR REPLACE INTO search_cache VALUES(?,?,?)');
  const trim = db.prepare('DELETE FROM search_cache WHERE rowid IN (SELECT rowid FROM search_cache ORDER BY expires DESC,rowid DESC LIMIT -1 OFFSET 2000)');
  const purge = db.prepare('DELETE FROM search_cache WHERE expires<=?');
  const count = db.prepare('INSERT INTO search_daily_stats VALUES(?,1,?,0) ON CONFLICT(day) DO UPDATE SET total_queries=total_queries+1,cache_hits=cache_hits+excluded.cache_hits');
  const reserve = db.prepare('INSERT INTO llm_daily_usage VALUES(?,1) ON CONFLICT(day) DO UPDATE SET count=count+1 WHERE count<?');
  const stats = db.prepare('SELECT * FROM search_daily_stats WHERE day=?');
  return {
    get(key, now = Date.now()) {
      const row = lookup.get(key,now);
      return row ? JSON.parse(row.value) : null;
    },
    set(key,value,now = Date.now()) {
      purge.run(now);
      put.run(key,JSON.stringify(value),now+DAY);
      trim.run();
    },
    recordQuery(hit,now = Date.now()) { count.run(dayOf(now),hit ? 1 : 0); },
    reserveLlm(limit,now = Date.now()) {
      return Number.isSafeInteger(limit) && limit > 0 && reserve.run(dayOf(now),limit).changes === 1;
    },
    stats(now = Date.now()) {
      return Array.from({length:7},(_,i) => {
        const day = dayOf(now-i*DAY);
        return {day,total_queries:0,cache_hits:0,llm_calls:0,...stats.get(day)};
      });
    },
    close() { db.close(); }
  };
}

export function createRateLimiter({trustCloudflare = process.env.TRUST_CLOUDFLARE === '1'} = {}) {
  const buckets = new Map();
  return (req,user,now = Date.now()) => {
    const cf = req.headers?.['cf-connecting-ip'];
    const ip = trustCloudflare && isIP(cf) ? cf : req.socket?.remoteAddress || 'unknown';
    const key = user?.id ? 'account:' + user.id : 'guest:' + ip;
    const times = (buckets.get(key) || []).filter(t => t > now-60000);
    if (times.length >= (user?.id ? 15 : 6)) throw invalid('搜索过于频繁，请稍后再试',429);
    if (buckets.size >= 20000 && !buckets.has(key)) {
      for (const [id,history] of buckets) {
        if (history.at(-1) > now-60000) break;
        buckets.delete(id);
      }
      if (buckets.size >= 20000) throw invalid('搜索繁忙，请稍后再试',429);
    }
    buckets.delete(key);
    buckets.set(key,[...times,now]);
  };
}

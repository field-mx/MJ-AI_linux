import { DatabaseSync } from 'node:sqlite';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { defaultEntityIndex, expandBilingualQuery, extractFeatures, tokenizeForFts } from './tokenizer.mjs';
import { computeMinHash, dedupAndClusterBatch } from './dedup-cluster.mjs';
import { bucketStartMs, detectBurstTerms, scoreEventCluster } from './burst-score.mjs';

const SEVEN_DAYS_MS = 7 * 24 * 3600 * 1000;

export function createEventsStore({ dbPath, entityIndex = defaultEntityIndex } = {}) {
  mkdirSync(dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;
    PRAGMA synchronous = NORMAL;

    CREATE TABLE IF NOT EXISTS major_events (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      summary TEXT NOT NULL,
      category TEXT NOT NULL,
      grade TEXT NOT NULL,
      impact_score REAL NOT NULL,
      hot_rank REAL NOT NULL,
      published_at TEXT NOT NULL,
      latest_at TEXT NOT NULL,
      official_url TEXT,
      is_burst INTEGER NOT NULL DEFAULT 0,
      burst_terms_json TEXT NOT NULL DEFAULT '[]',
      score_breakdown_json TEXT NOT NULL DEFAULT '{}',
      entities_json TEXT NOT NULL DEFAULT '[]',
      tickers_json TEXT NOT NULL DEFAULT '[]',
      source_count INTEGER NOT NULL DEFAULT 1,
      view_kind TEXT NOT NULL DEFAULT 'cluster',
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_major_events_latest ON major_events(latest_at DESC);
    CREATE INDEX IF NOT EXISTS idx_major_events_hot ON major_events(hot_rank DESC);
    CREATE INDEX IF NOT EXISTS idx_major_events_impact ON major_events(impact_score DESC);
    CREATE INDEX IF NOT EXISTS idx_major_events_grade ON major_events(grade);

    CREATE TABLE IF NOT EXISTS event_sources (
      id TEXT PRIMARY KEY,
      event_id TEXT NOT NULL,
      source_id TEXT NOT NULL,
      source_name TEXT NOT NULL,
      domain TEXT NOT NULL,
      tier INTEGER NOT NULL,
      lang TEXT NOT NULL,
      title TEXT NOT NULL,
      summary TEXT NOT NULL,
      url TEXT NOT NULL,
      published_at TEXT NOT NULL,
      official_ref_url TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_event_sources_event ON event_sources(event_id);

    CREATE TABLE IF NOT EXISTS event_entities (
      event_id TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      PRIMARY KEY (event_id, entity_id)
    );
    CREATE INDEX IF NOT EXISTS idx_event_entities_entity ON event_entities(entity_id);

    CREATE TABLE IF NOT EXISTS token_buckets (
      term TEXT NOT NULL,
      bucket_ts INTEGER NOT NULL,
      count INTEGER NOT NULL DEFAULT 0,
      distinct_domains INTEGER NOT NULL DEFAULT 0,
      domains_json TEXT NOT NULL DEFAULT '[]',
      PRIMARY KEY (term, bucket_ts)
    );
    CREATE INDEX IF NOT EXISTS idx_token_buckets_ts ON token_buckets(bucket_ts);

    CREATE TABLE IF NOT EXISTS source_state (
      source_id TEXT PRIMARY KEY,
      status TEXT NOT NULL,
      etag TEXT,
      last_modified TEXT,
      snapshot_json TEXT,
      last_attempt_at TEXT,
      last_success_at TEXT,
      last_error TEXT
    );

    CREATE VIRTUAL TABLE IF NOT EXISTS events_fts USING fts5(
      event_id UNINDEXED,
      title_zh_seg,
      title_en,
      entities_norm,
      summary_seg,
      tokenize = 'unicode61'
    );
  `);

  function upsertClusters(clusters = [], { viewKind = 'cluster' } = {}) {
    const nowIso = new Date().toISOString();
    const upsertEvent = db.prepare(`
      INSERT INTO major_events (
        id, title, summary, category, grade, impact_score, hot_rank,
        published_at, latest_at, official_url, is_burst, burst_terms_json,
        score_breakdown_json, entities_json, tickers_json, source_count, view_kind, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        title = excluded.title,
        summary = excluded.summary,
        category = excluded.category,
        grade = excluded.grade,
        impact_score = excluded.impact_score,
        hot_rank = excluded.hot_rank,
        published_at = excluded.published_at,
        latest_at = excluded.latest_at,
        official_url = excluded.official_url,
        is_burst = excluded.is_burst,
        burst_terms_json = excluded.burst_terms_json,
        score_breakdown_json = excluded.score_breakdown_json,
        entities_json = excluded.entities_json,
        tickers_json = excluded.tickers_json,
        source_count = excluded.source_count,
        view_kind = excluded.view_kind,
        updated_at = excluded.updated_at
    `);
    const deleteSources = db.prepare('DELETE FROM event_sources WHERE event_id = ?');
    const insertSource = db.prepare(`
      INSERT INTO event_sources (id, event_id, source_id, source_name, domain, tier, lang, title, summary, url, published_at, official_ref_url)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const deleteEntities = db.prepare('DELETE FROM event_entities WHERE event_id = ?');
    const insertEntity = db.prepare('INSERT OR IGNORE INTO event_entities (event_id, entity_id) VALUES (?, ?)');
    const deleteFts = db.prepare('DELETE FROM events_fts WHERE event_id = ?');
    const insertFts = db.prepare('INSERT INTO events_fts (event_id, title_zh_seg, title_en, entities_norm, summary_seg) VALUES (?, ?, ?, ?, ?)');

    db.exec('BEGIN');
    try {
      for (const c of clusters) {
        const entityIds = [...new Set(c.entities || [])];
        const entitiesMeta = entityIds.map((id) => entityIndex.byId.get(id)).filter(Boolean);
        const tickers = [...new Set(entitiesMeta.map((e) => e.ticker).filter(Boolean))];
        const sources = c.sources || [];
        const kind = c.viewKind || viewKind;

        upsertEvent.run(
          c.id,
          c.title,
          c.summary || c.title,
          c.category || 'application',
          c.grade || 'B',
          Number(c.impactScore ?? 50),
          Number(c.hotRank ?? 50),
          c.publishedAt || nowIso,
          c.latestAt || c.publishedAt || nowIso,
          c.officialUrl || null,
          c.isBurst ? 1 : 0,
          JSON.stringify(c.burstTerms || []),
          JSON.stringify(c.scoreBreakdown || {}),
          JSON.stringify(entityIds),
          JSON.stringify(tickers),
          sources.length || 1,
          kind,
          nowIso
        );

        deleteSources.run(c.id);
        sources.forEach((s, idx) => {
          const sid = `${c.id}_s_${idx}_${String(s.sourceId || 'src')}`;
          insertSource.run(
            sid,
            c.id,
            s.sourceId || 'unknown',
            s.sourceName || s.domain || '公开来源',
            s.domain || '',
            Number(s.tier || 2),
            s.lang || 'en',
            s.title || c.title,
            s.summary || '',
            s.url || '',
            s.publishedAt || c.publishedAt || nowIso,
            s.officialRefUrl || null
          );
        });

        deleteEntities.run(c.id);
        for (const eid of entityIds) insertEntity.run(c.id, eid);

        const titleZhSeg = tokenizeForFts(c.title, entityIndex);
        const titleEn = [c.title, ...sources.filter((s) => s.lang === 'en').map((s) => s.title)].join(' ').toLowerCase();
        const entitiesNorm = entitiesMeta
          .flatMap((e) => [e.id, e.zh, e.en, e.ticker, ...(e.aliases || [])])
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        const summarySeg = tokenizeForFts(`${c.summary || ''} ${sources.map((s) => s.summary || '').join(' ')}`, entityIndex);

        deleteFts.run(c.id);
        insertFts.run(c.id, titleZhSeg, titleEn, entitiesNorm, summarySeg);
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }

  function recordTokenBuckets(items = [], nowMs = Date.now()) {
    const upsert = db.prepare(`
      INSERT INTO token_buckets (term, bucket_ts, count, distinct_domains, domains_json)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(term, bucket_ts) DO UPDATE SET
        count = token_buckets.count + excluded.count,
        domains_json = excluded.domains_json,
        distinct_domains = excluded.distinct_domains
    `);
    const getBucket = db.prepare('SELECT domains_json FROM token_buckets WHERE term = ? AND bucket_ts = ?');
    const prune = db.prepare('DELETE FROM token_buckets WHERE bucket_ts < ?');

    const termMap = new Map();
    for (const item of items) {
      const bTs = bucketStartMs(item.publishedAt || nowMs);
      const toks = tokenizeForFts(`${item.title || ''} ${item.summary || ''}`, entityIndex).split(/\s+/).filter((t) => t.length >= 2);
      const uniqueToks = new Set(toks);
      for (const term of uniqueToks) {
        const key = `${term}::${bTs}`;
        if (!termMap.has(key)) termMap.set(key, { term, bTs, count: 0, domains: new Set() });
        const entry = termMap.get(key);
        entry.count += 1;
        if (item.domain) entry.domains.add(item.domain);
      }
    }

    db.exec('BEGIN');
    try {
      for (const { term, bTs, count, domains } of termMap.values()) {
        const prev = getBucket.get(term, bTs);
        const mergedDomains = new Set(prev ? JSON.parse(prev.domains_json || '[]') : []);
        for (const d of domains) mergedDomains.add(d);
        const arr = [...mergedDomains];
        upsert.run(term, bTs, count, arr.length, JSON.stringify(arr));
      }
      prune.run(bucketStartMs(nowMs) - SEVEN_DAYS_MS - 24 * 3600 * 1000);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }

  function getRecentBucketRows(nowMs = Date.now()) {
    const minTs = bucketStartMs(nowMs) - SEVEN_DAYS_MS;
    return db.prepare('SELECT term, bucket_ts, count, distinct_domains FROM token_buckets WHERE bucket_ts >= ?').all(minTs);
  }

  function getKnownSourceUrls() {
    const rows = db.prepare('SELECT DISTINCT url FROM event_sources').all();
    return new Set(rows.map((r) => r.url).filter(Boolean));
  }

  function getActiveClusters(windowMs = 48 * 3600 * 1000, nowMs = Date.now()) {
    const cutoff = new Date(nowMs - windowMs).toISOString();
    const rows = db.prepare("SELECT * FROM major_events WHERE view_kind = 'cluster' AND latest_at >= ?").all(cutoff);
    const getSources = db.prepare('SELECT * FROM event_sources WHERE event_id = ?');
    return rows.map((r) => {
      const srcRows = getSources.all(r.id);
      const sources = srcRows.map((s) => ({
        sourceId: s.source_id,
        sourceName: s.source_name,
        domain: s.domain,
        tier: s.tier,
        lang: s.lang,
        title: s.title,
        summary: s.summary,
        url: s.url,
        publishedAt: s.published_at,
        officialRefUrl: s.official_ref_url,
        minHash: computeMinHash(`${s.title} ${s.summary || ''}`)
      }));
      const feat = extractFeatures(`${r.title} ${r.summary || ''} ${sources.map((s) => s.title).join(' ')}`, entityIndex);
      return {
        id: r.id,
        title: r.title,
        summary: r.summary,
        category: r.category,
        grade: r.grade,
        impactScore: r.impact_score,
        hotRank: r.hot_rank,
        publishedAt: r.published_at,
        latestAt: r.latest_at,
        officialUrl: r.official_url,
        entities: JSON.parse(r.entities_json || '[]'),
        versions: feat.versions,
        arxivIds: feat.arxivIds,
        sources
      };
    });
  }

  function getSourceState(sourceId) {
    return db.prepare('SELECT * FROM source_state WHERE source_id = ?').get(sourceId) || null;
  }

  function setSourceState(state) {
    db.prepare(`
      INSERT INTO source_state (source_id, status, etag, last_modified, snapshot_json, last_attempt_at, last_success_at, last_error)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(source_id) DO UPDATE SET
        status = excluded.status,
        etag = COALESCE(excluded.etag, source_state.etag),
        last_modified = COALESCE(excluded.last_modified, source_state.last_modified),
        snapshot_json = COALESCE(excluded.snapshot_json, source_state.snapshot_json),
        last_attempt_at = excluded.last_attempt_at,
        last_success_at = COALESCE(excluded.last_success_at, source_state.last_success_at),
        last_error = excluded.last_error
    `).run(
      state.sourceId,
      state.status || 'ready',
      state.etag || null,
      state.lastModified || null,
      state.snapshotJson || null,
      state.lastAttemptAt || new Date().toISOString(),
      state.lastSuccessAt || null,
      state.lastError || null
    );
  }

  function formatEventRow(row, sources = []) {
    const entityIds = JSON.parse(row.entities_json || '[]');
    const entities = entityIds.map((id) => {
      const e = entityIndex.byId.get(id);
      return e ? { id: e.id, zh: e.zh, en: e.en, tier: e.tier, ticker: e.ticker || null } : { id, zh: id, en: id, tier: 'B', ticker: null };
    });
    return {
      id: row.id,
      title: row.title,
      summary: row.summary,
      category: row.category,
      grade: row.grade,
      impactScore: row.impact_score,
      hotRank: row.hot_rank,
      publishedAt: row.published_at,
      latestAt: row.latest_at,
      officialUrl: row.official_url,
      isBurst: Boolean(row.is_burst),
      burstTerms: JSON.parse(row.burst_terms_json || '[]'),
      scoreBreakdown: JSON.parse(row.score_breakdown_json || '{}'),
      entities,
      relatedTickers: JSON.parse(row.tickers_json || '[]'),
      sourceCount: row.source_count,
      viewKind: row.view_kind,
      sources: sources.map((s) => ({
        sourceId: s.source_id,
        sourceName: s.source_name,
        domain: s.domain,
        tier: s.tier,
        lang: s.lang,
        title: s.title,
        url: s.url,
        publishedAt: s.published_at
      }))
    };
  }

  function buildFilterSql(params = {}) {
    const clauses = [];
    const args = [];
    const view = ['clusters', 'flash', 'history'].includes(params.view) ? params.view : 'clusters';
    if (view === 'history') clauses.push("m.view_kind = 'history'");
    else if (view === 'clusters') clauses.push("m.view_kind = 'cluster'");
    else if (view === 'flash') clauses.push("m.view_kind != 'history'");

    if (params.grade === 'S') clauses.push("m.grade = 'S'");
    else if (params.grade === 'SA') clauses.push("m.grade IN ('S', 'A')");

    if (params.category && params.category !== 'all') {
      clauses.push('m.category = ?');
      args.push(String(params.category));
    }
    if (params.officialOnly === '1' || params.officialOnly === true) {
      clauses.push('m.official_url IS NOT NULL');
    }
    const nowMs = Date.now();
    const winMap = { '24h': 86400000, '7d': 7 * 86400000, '30d': 30 * 86400000, '1y': 365 * 86400000 };
    if (params.window && winMap[params.window]) {
      clauses.push('m.latest_at >= ?');
      args.push(new Date(nowMs - winMap[params.window]).toISOString());
    }
    if (params.entity) {
      clauses.push('EXISTS (SELECT 1 FROM event_entities ee WHERE ee.event_id = m.id AND ee.entity_id = ?)');
      args.push(String(params.entity));
    }

    return {
      whereSql: clauses.length ? `WHERE ${clauses.join(' AND ')}` : '',
      args
    };
  }

  function searchEvents(params = {}) {
    const limit = Math.max(1, Math.min(50, Number(params.limit || 20)));
    const offset = Math.max(0, Number(params.offset || 0));
    const sort = ['rrf', 'hot', 'latest', 'impact'].includes(params.sort) ? params.sort : (params.q ? 'rrf' : params.view === 'flash' ? 'latest' : 'hot');
    const rawQ = String(params.q || '').trim();
    const { whereSql, args } = buildFilterSql(params);

    let rows = [];
    let total = 0;

    if (rawQ) {
      const { ftsQuery, matchedEntityIds } = expandBilingualQuery(rawQ, entityIndex);
      const rrfScores = new Map();
      const rowById = new Map();

      const addLeg = (list, weight) => {
        list.forEach((row, idx) => {
          rowById.set(row.id, row);
          const score = weight / (60 + idx + 1);
          rrfScores.set(row.id, (rrfScores.get(row.id) || 0) + score);
        });
      };

      // Leg 1: FTS5 BM25F Top 60
      if (ftsQuery) {
        try {
          const ftsRows = db.prepare(`
            SELECT m.*, bm25(events_fts, 0.0, 10.0, 10.0, 8.0, 2.0) AS rank_score
            FROM events_fts
            JOIN major_events m ON m.id = events_fts.event_id
            ${whereSql ? `${whereSql} AND` : 'WHERE'} events_fts MATCH ?
            ORDER BY rank_score ASC
            LIMIT 60
          `).all(...args, ftsQuery);
          addLeg(ftsRows, 1.2);
        } catch {
          // Fallback silently if FTS5 rejects unusual input
        }
      }

      // Leg 2: Normalized Entity Match Top 60
      if (matchedEntityIds.length) {
        const placeholders = matchedEntityIds.map(() => '?').join(',');
        const entRows = db.prepare(`
          SELECT DISTINCT m.*
          FROM major_events m
          JOIN event_entities ee ON ee.event_id = m.id
          ${whereSql ? `${whereSql} AND` : 'WHERE'} ee.entity_id IN (${placeholders})
          ORDER BY m.impact_score DESC, m.latest_at DESC
          LIMIT 60
        `).all(...args, ...matchedEntityIds);
        addLeg(entRows, 1.0);
      }

      // Leg 3: 30d Hot Rank matching FTS or entity
      if (ftsQuery) {
        try {
          const cutoff30 = new Date(Date.now() - 30 * 86400000).toISOString();
          const hotRows = db.prepare(`
            SELECT m.*
            FROM events_fts
            JOIN major_events m ON m.id = events_fts.event_id
            ${whereSql ? `${whereSql} AND` : 'WHERE'} m.latest_at >= ? AND events_fts MATCH ?
            ORDER BY m.hot_rank DESC
            LIMIT 60
          `).all(...args, cutoff30, ftsQuery);
          addLeg(hotRows, 0.8);
        } catch {
          // Safe fallback
        }
      }

      const fused = [...rowById.values()];
      fused.sort((a, b) => {
        if (sort === 'latest') return String(b.latest_at).localeCompare(String(a.latest_at));
        if (sort === 'impact') return b.impact_score - a.impact_score || String(b.latest_at).localeCompare(String(a.latest_at));
        if (sort === 'hot') return b.hot_rank - a.hot_rank || String(b.latest_at).localeCompare(String(a.latest_at));
        return (rrfScores.get(b.id) || 0) - (rrfScores.get(a.id) || 0);
      });
      total = fused.length;
      rows = fused.slice(offset, offset + limit);
    } else {
      const orderSql = sort === 'latest'
        ? 'ORDER BY m.latest_at DESC, m.impact_score DESC'
        : sort === 'impact'
          ? 'ORDER BY m.impact_score DESC, m.latest_at DESC'
          : 'ORDER BY m.hot_rank DESC, m.latest_at DESC';
      total = Number(db.prepare(`SELECT COUNT(*) AS cnt FROM major_events m ${whereSql}`).get(...args)?.cnt || 0);
      rows = db.prepare(`SELECT m.* FROM major_events m ${whereSql} ${orderSql} LIMIT ? OFFSET ?`).all(...args, limit, offset);
    }

    const getSources = db.prepare('SELECT * FROM event_sources WHERE event_id = ? ORDER BY tier ASC, published_at ASC');
    const items = rows.map((r) => formatEventRow(r, getSources.all(r.id)));
    const burstTerms = detectBurstTerms(getRecentBucketRows());
    const lastSuccess = db.prepare('SELECT MAX(last_success_at) AS ts FROM source_state').get()?.ts || null;
    const categoryRows = db.prepare('SELECT category, COUNT(*) AS count FROM major_events GROUP BY category').all();

    return {
      items,
      total,
      limit,
      offset,
      view: ['clusters', 'flash', 'history'].includes(params.view) ? params.view : 'clusters',
      burstTerms,
      facets: {
        categories: categoryRows
      },
      lastRefreshedAt: lastSuccess
    };
  }

  function getEventById(id) {
    const row = db.prepare('SELECT * FROM major_events WHERE id = ?').get(id);
    if (!row) return null;
    const sources = db.prepare('SELECT * FROM event_sources WHERE event_id = ? ORDER BY tier ASC, published_at ASC').all(id);
    return formatEventRow(row, sources);
  }

  function getRssEvents({ days = 30, limit = 30 } = {}) {
    const cutoff = new Date(Date.now() - days * 86400000).toISOString();
    const rows = db.prepare(`
      SELECT * FROM major_events
      WHERE view_kind = 'cluster' AND grade IN ('S', 'A') AND latest_at >= ?
      ORDER BY latest_at DESC, impact_score DESC
      LIMIT ?
    `).all(cutoff, limit);
    const getSources = db.prepare('SELECT * FROM event_sources WHERE event_id = ? ORDER BY tier ASC, published_at ASC');
    return rows.map((r) => formatEventRow(r, getSources.all(r.id)));
  }

  function ensureBootstrapped({ timelineConfig, contentPath } = {}) {
    const count = Number(db.prepare('SELECT COUNT(*) AS cnt FROM major_events').get()?.cnt || 0);
    if (count > 0) return false;

    const clustersToInsert = [];
    if (timelineConfig?.events?.length) {
      for (const evt of timelineConfig.events) {
        if (evt.published === false) continue;
        const isoDate = /^\d{4}-\d{2}-\d{2}$/.test(evt.eventDate)
          ? `${evt.eventDate}T00:00:00.000Z`
          : /^\d{4}-\d{2}$/.test(evt.eventDate)
            ? `${evt.eventDate}-01T00:00:00.000Z`
            : /^\d{4}$/.test(evt.eventDate)
              ? `${evt.eventDate}-01-01T00:00:00.000Z`
              : new Date().toISOString();
        clustersToInsert.push({
          id: `hist_${evt.id}`,
          title: evt.title,
          summary: evt.meaning || evt.title,
          category: 'research',
          grade: 'S',
          impactScore: 88,
          hotRank: 20,
          publishedAt: isoDate,
          latestAt: isoDate,
          officialUrl: evt.canonicalUrl || null,
          isBurst: false,
          burstTerms: [],
          scoreBreakdown: { auth: 95, diversity: 60, velocity: 40, signal: 90, noise: 0 },
          entities: [],
          viewKind: 'history',
          sources: [{
            sourceId: evt.sourceId || 'history',
            sourceName: evt.sourceName || '历史文献',
            domain: evt.canonicalUrl ? (() => { try { return new URL(evt.canonicalUrl).hostname; } catch { return ''; } })() : '',
            tier: 1,
            lang: 'zh',
            title: evt.title,
            summary: evt.meaning || '',
            url: evt.canonicalUrl || '',
            publishedAt: isoDate
          }]
        });
      }
    }

    if (contentPath && existsSync(contentPath)) {
      try {
        const content = JSON.parse(readFileSync(contentPath, 'utf8'));
        const news = (content.news || [])
          .filter((n) => n.published !== false)
          .sort((a, b) => String(b.publishedAt || b.fetchedAt || '').localeCompare(String(a.publishedAt || a.fetchedAt || '')))
          .slice(0, 30);
        const rawItems = news.map((n) => {
          let domain = '';
          try { domain = new URL(n.canonicalUrl).hostname; } catch {}
          return {
            sourceId: n.sourceId || 'content-store',
            sourceName: n.authorName || n.sourceId || '公开来源',
            domain,
            tier: 2,
            lang: n.originalLanguage === 'zh' || /[\u4e00-\u9fff]/.test(n.displayTitle || '') ? 'zh' : 'en',
            title: n.displayTitle || n.originalTitle || '',
            summary: n.aiBrief?.tldr || n.extracted?.lead || n.summary || '',
            url: n.canonicalUrl,
            publishedAt: n.publishedAt || n.fetchedAt || new Date().toISOString()
          };
        }).filter((x) => x.title && x.url);

        const { clusters } = dedupAndClusterBatch(rawItems, [], entityIndex);
        for (const c of clusters) {
          const scored = scoreEventCluster(c, entityIndex, []);
          clustersToInsert.push({ ...c, ...scored, viewKind: 'cluster' });
        }
      } catch {
        // Ignore bootstrap content-store errors
      }
    }

    if (clustersToInsert.length) upsertClusters(clustersToInsert);
    return true;
  }

  return {
    db,
    upsertClusters,
    recordTokenBuckets,
    getRecentBucketRows,
    getKnownSourceUrls,
    getActiveClusters,
    getSourceState,
    setSourceState,
    searchEvents,
    getEventById,
    getRssEvents,
    ensureBootstrapped,
    close: () => db.close()
  };
}

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { defaultEntityIndex, extractFeatures, normalizeText } from './tokenizer.mjs';
import { dedupAndClusterBatch } from './dedup-cluster.mjs';
import { detectBurstTerms, scoreEventCluster } from './burst-score.mjs';

const DEFAULT_SOURCES_PATH = new URL('../../config/event-sources.json', import.meta.url);
const MAX_BODY_BYTES = 2 * 1024 * 1024;
const TIMEOUT_MS = 8000;

function decodeXml(value = '') {
  return String(value || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(?:amp|lt|gt|quot|apos|nbsp|#(\d+)|#x([0-9a-f]+));/gi, (m, dec, hex) => {
      if (dec || hex) {
        const cp = hex ? parseInt(hex, 16) : Number(dec);
        return cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : '';
      }
      return ({ '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'", '&nbsp;': ' ' }[m.toLowerCase()] || '');
    })
    .replace(/\s+/g, ' ')
    .trim();
}

function xmlField(block, tag) {
  const m = block.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'i'));
  return m ? decodeXml(m[1]) : '';
}

function safeHttpsUrl(raw, allowedHosts = []) {
  try {
    const u = new URL(String(raw || '').trim());
    if (u.protocol !== 'https:' || u.username || u.password) return null;
    if (allowedHosts.length && !allowedHosts.includes(u.hostname)) return null;
    u.hash = '';
    for (const k of [...u.searchParams.keys()]) {
      if (/^utm_|^(from|spm)$/i.test(k)) u.searchParams.delete(k);
    }
    return u;
  } catch {
    return null;
  }
}

export function parseRssItems(xml, source, entityIndex) {
  if (typeof xml !== 'string' || /<!DOCTYPE|<!ENTITY/i.test(xml)) return [];
  const items = [];
  for (const m of xml.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)) {
    const block = m[1];
    const title = xmlField(block, 'title').slice(0, 240);
    const link = safeHttpsUrl(xmlField(block, 'link'));
    if (!title || !link) continue;
    const summary = (xmlField(block, 'description') || xmlField(block, 'content:encoded')).slice(0, 400);
    const pubRaw = xmlField(block, 'pubDate') || xmlField(block, 'dc:date');
    const publishedAt = pubRaw && Number.isFinite(Date.parse(pubRaw)) ? new Date(pubRaw).toISOString() : new Date().toISOString();

    if (source.requireEntityMatch) {
      const feat = extractFeatures(`${title} ${summary}`, entityIndex);
      if (!feat.entities.length) continue;
    }
    if (source.requireAiFilter) {
      const feat = extractFeatures(`${title} ${summary}`, entityIndex);
      if (!feat.entities.length && !/\bAI\b|LLM|Agent|人工智能|大模型/i.test(title)) continue;
    }

    items.push({
      sourceId: source.id,
      sourceName: source.name,
      domain: link.hostname,
      tier: source.tier,
      lang: source.lang || (/[\u4e00-\u9fff]/.test(title) ? 'zh' : 'en'),
      title,
      summary: summary || title,
      url: link.href,
      publishedAt
    });
    if (items.length >= 25) break;
  }
  return items;
}

export function parseAtomItems(xml, source) {
  if (typeof xml !== 'string' || /<!DOCTYPE|<!ENTITY/i.test(xml)) return [];
  const items = [];
  for (const m of xml.matchAll(/<entry(?:\s[^>]*)?>([\s\S]*?)<\/entry>/gi)) {
    const block = m[1];
    const title = xmlField(block, 'title').slice(0, 240);
    const linkMatch = block.match(/<link\b[^>]*\bhref=["']([^"']+)["'][^>]*>/i);
    const link = safeHttpsUrl(linkMatch?.[1]);
    if (!title || !link) continue;
    const summary = (xmlField(block, 'summary') || xmlField(block, 'content')).slice(0, 400);
    const pubRaw = xmlField(block, 'updated') || xmlField(block, 'published');
    const publishedAt = pubRaw && Number.isFinite(Date.parse(pubRaw)) ? new Date(pubRaw).toISOString() : new Date().toISOString();
    items.push({
      sourceId: source.id,
      sourceName: source.name,
      domain: link.hostname,
      tier: source.tier,
      lang: source.lang || 'en',
      title: `${source.name.replace(/^GitHub\s+/i, '')} ${title}`,
      summary: summary || title,
      url: link.href,
      publishedAt,
      category: 'open-source'
    });
    if (items.length >= 10) break;
  }
  return items;
}

async function fetchTextWithGuard(url, { fetchImpl = fetch, allowedHosts = [], etag, lastModified } = {}) {
  const parsed = safeHttpsUrl(url, allowedHosts);
  if (!parsed) throw new Error(`Disallowed host for ${url}`);
  const headers = { 'user-agent': 'MijieAI-Events/1.0' };
  if (etag) headers['if-none-match'] = etag;
  if (lastModified) headers['if-modified-since'] = lastModified;

  const response = await fetchImpl(parsed.href, {
    redirect: 'manual',
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers
  });
  if (response.status === 304) return { notModified: true };
  if (!response.ok || response.status >= 300) throw new Error(`HTTP ${response.status}`);
  if (Number(response.headers.get('content-length')) > MAX_BODY_BYTES) {
    await response.body?.cancel();
    throw new Error('Response too large');
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.byteLength;
    if (size > MAX_BODY_BYTES) throw new Error('Response too large');
    chunks.push(chunk);
  }
  return {
    notModified: false,
    body: Buffer.concat(chunks).toString('utf8'),
    etag: response.headers.get('etag'),
    lastModified: response.headers.get('last-modified')
  };
}

export function detectLeaderboardChanges(content, previousSnapshot = {}) {
  const rawBoards = Array.isArray(content?.rankings)
    ? content.rankings
    : (content?.rankings?.boards || content?.boards || []);
  const signals = [];
  const nextSnapshot = {};

  for (const board of rawBoards) {
    const id = board.source?.id || board.sourceId || board.id;
    const name = board.source?.name || board.metricName || board.name || id;
    if (!id) continue;
    const rawEntries = Array.isArray(board.entries)
      ? [...board.entries].sort((a, b) => {
          const ra = Number(a.sourceRank), rb = Number(b.sourceRank);
          if (Number.isFinite(ra) && Number.isFinite(rb) && ra !== rb) return ra - rb;
          return Number(b.score || 0) - Number(a.score || 0);
        })
      : (board.visibleSnapshot?.rows || board.rows || []);
    const topIds = rawEntries
      .slice(0, 3)
      .map((r) => r.sourceModelName || r.modelName || r.name || r.modelId || r.id)
      .filter(Boolean);
    if (!topIds.length) continue;
    nextSnapshot[id] = topIds;

    const prevTop = previousSnapshot[id] || [];
    if (!prevTop.length) continue;

    if (topIds[0] !== prevTop[0]) {
      signals.push({
        sourceId: 'leaderboard-delta',
        sourceName: `榜单监测 · ${name}`,
        domain: 'mijie.work',
        tier: 3,
        lang: 'zh',
        title: `${topIds[0]} 登顶 ${name} 榜单 #1`,
        summary: `站内评测榜单 ${name} 最新快照显示，${topIds[0]} 取代 ${prevTop[0]} 成为当前 #1，Top 3 为 ${topIds.join('、')}。`,
        url: `https://mijie.work/?view=rankings&source=${encodeURIComponent(id)}#${encodeURIComponent(topIds[0])}`,
        publishedAt: new Date().toISOString(),
        category: 'benchmark'
      });
    } else {
      for (const newcomer of topIds) {
        if (!prevTop.includes(newcomer)) {
          signals.push({
            sourceId: 'leaderboard-delta',
            sourceName: `榜单监测 · ${name}`,
            domain: 'mijie.work',
            tier: 3,
            lang: 'zh',
            title: `${newcomer} 新晋 ${name} 榜单 Top 3`,
            summary: `站内评测榜单 ${name} 最新快照显示，${newcomer} 首次进入前三（当前 Top 3：${topIds.join('、')}）。`,
            url: `https://mijie.work/?view=rankings&source=${encodeURIComponent(id)}#${encodeURIComponent(newcomer)}`,
            publishedAt: new Date().toISOString(),
            category: 'benchmark'
          });
        }
      }
    }
  }
  return { signals, nextSnapshot };
}

export async function runEventsIngest({
  store,
  contentPath,
  sourcesPath = DEFAULT_SOURCES_PATH,
  entityIndex = defaultEntityIndex,
  fetchImpl = fetch,
  skipRemote = false,
  dryRun = false,
  now = Date.now
} = {}) {
  const sources = JSON.parse(readFileSync(sourcesPath, 'utf8')).filter((s) => s.enabled !== false);
  const nowMs = now();
  const atIso = new Date(nowMs).toISOString();
  const collectedItems = [];
  const sourceResults = [];

  const remoteSources = skipRemote ? [] : sources.filter((s) => ['rss', 'atom', 'hn'].includes(s.adapter));
  const localSources = sources.filter((s) => ['content-store', 'leaderboard-delta'].includes(s.adapter));

  // Remote sources in batches of 3
  for (let i = 0; i < remoteSources.length; i += 3) {
    const batch = remoteSources.slice(i, i + 3);
    await Promise.all(batch.map(async (source) => {
      const prevState = store.getSourceState(source.id);
      try {
        if (source.adapter === 'hn') {
          const res = await fetchTextWithGuard(source.endpoint, { fetchImpl, allowedHosts: source.allowedHosts });
          const ids = JSON.parse(res.body || '[]').slice(0, 40);
          const hnItems = [];
          for (const id of ids) {
            try {
              const itemRes = await fetchTextWithGuard(`https://hacker-news.firebaseio.com/v0/item/${id}.json`, { fetchImpl, allowedHosts: ['hacker-news.firebaseio.com'] });
              const obj = JSON.parse(itemRes.body || '{}');
              if (!obj.title || Number(obj.score || 0) < (source.minScore || 150)) continue;
              const u = safeHttpsUrl(obj.url || `https://news.ycombinator.com/item?id=${id}`);
              if (!u) continue;
              const feat = extractFeatures(obj.title, entityIndex);
              if (!feat.entities.length) continue;
              hnItems.push({
                sourceId: source.id,
                sourceName: 'Hacker News',
                domain: u.hostname,
                tier: source.tier,
                lang: 'en',
                title: normalizeText(obj.title),
                summary: `${normalizeText(obj.title)} (HN Score: ${obj.score})`,
                url: u.href,
                publishedAt: obj.time ? new Date(obj.time * 1000).toISOString() : atIso,
                externalHeat: Number(obj.score || 0)
              });
            } catch {}
          }
          collectedItems.push(...hnItems);
          if (!dryRun) store.setSourceState({ sourceId: source.id, status: 'ready', lastAttemptAt: atIso, lastSuccessAt: atIso, lastError: null });
          sourceResults.push({ id: source.id, status: 'ready', count: hnItems.length });
        } else {
          const res = await fetchTextWithGuard(source.endpoint, {
            fetchImpl,
            allowedHosts: source.allowedHosts,
            etag: prevState?.etag,
            lastModified: prevState?.last_modified
          });
          if (res.notModified) {
            if (!dryRun) store.setSourceState({ sourceId: source.id, status: 'ready', lastAttemptAt: atIso, lastSuccessAt: atIso, lastError: null });
            sourceResults.push({ id: source.id, status: 'not_modified', count: 0 });
            return;
          }
          const parsed = source.adapter === 'atom'
            ? parseAtomItems(res.body, source)
            : parseRssItems(res.body, source, entityIndex);
          collectedItems.push(...parsed);
          if (!dryRun) {
            store.setSourceState({
              sourceId: source.id,
              status: 'ready',
              etag: res.etag,
              lastModified: res.lastModified,
              lastAttemptAt: atIso,
              lastSuccessAt: atIso,
              lastError: null
            });
          }
          sourceResults.push({ id: source.id, status: 'ready', count: parsed.length });
        }
      } catch (err) {
        if (!dryRun) {
          store.setSourceState({ sourceId: source.id, status: 'error', lastAttemptAt: atIso, lastError: String(err.message || err).slice(0, 160) });
        }
        sourceResults.push({ id: source.id, status: 'error', count: 0, error: String(err.message || err).slice(0, 120) });
      }
    }));
  }

  // Local content-store & leaderboard-delta
  if (contentPath && existsSync(contentPath)) {
    try {
      const content = JSON.parse(readFileSync(contentPath, 'utf8'));
      for (const source of localSources) {
        if (source.adapter === 'content-store') {
          const news = (content.news || [])
            .filter((n) => n.published !== false)
            .sort((a, b) => String(b.publishedAt || b.fetchedAt || '').localeCompare(String(a.publishedAt || a.fetchedAt || '')))
            .slice(0, 50);
          let added = 0;
          for (const n of news) {
            const u = safeHttpsUrl(n.canonicalUrl);
            if (!u) continue;
            collectedItems.push({
              sourceId: n.sourceId || source.id,
              sourceName: n.authorName || n.sourceId || '站内资讯',
              domain: u.hostname,
              tier: source.tier,
              lang: n.originalLanguage === 'zh' || /[\u4e00-\u9fff]/.test(n.displayTitle || '') ? 'zh' : 'en',
              title: n.displayTitle || n.originalTitle || '',
              summary: n.aiBrief?.tldr || n.extracted?.lead || n.summary || '',
              url: u.href,
              publishedAt: n.publishedAt || n.fetchedAt || atIso
            });
            added++;
          }
          if (!dryRun) store.setSourceState({ sourceId: source.id, status: 'ready', lastAttemptAt: atIso, lastSuccessAt: atIso, lastError: null });
          sourceResults.push({ id: source.id, status: 'ready', count: added });
        } else if (source.adapter === 'leaderboard-delta') {
          const prevState = store.getSourceState(source.id);
          const prevSnap = prevState?.snapshot_json ? JSON.parse(prevState.snapshot_json) : {};
          const { signals, nextSnapshot } = detectLeaderboardChanges(content, prevSnap);
          collectedItems.push(...signals);
          if (!dryRun) {
            store.setSourceState({
              sourceId: source.id,
              status: 'ready',
              snapshotJson: JSON.stringify(nextSnapshot),
              lastAttemptAt: atIso,
              lastSuccessAt: atIso,
              lastError: null
            });
          }
          sourceResults.push({ id: source.id, status: 'ready', count: signals.length });
        }
      }
    } catch (err) {
      sourceResults.push({ id: 'local-content', status: 'error', count: 0, error: String(err.message || err).slice(0, 120) });
    }
  }

  const knownUrls = typeof store.getKnownSourceUrls === 'function' ? store.getKnownSourceUrls() : new Set();
  const newItemsForBuckets = collectedItems.filter((item) => item.url && !knownUrls.has(item.url));
  if (!dryRun && newItemsForBuckets.length) {
    store.recordTokenBuckets(newItemsForBuckets, nowMs);
  }
  const bucketRows = store.getRecentBucketRows(nowMs);
  const burstTerms = detectBurstTerms(bucketRows);
  const existingClusters = store.getActiveClusters(48 * 3600 * 1000, nowMs);
  const { clusters, deduplicatedCount } = dedupAndClusterBatch(collectedItems, existingClusters, entityIndex);

  const scoredClusters = clusters.map((c) => {
    const scored = scoreEventCluster(c, entityIndex, burstTerms, nowMs);
    return { ...c, ...scored, viewKind: 'cluster' };
  });

  if (!dryRun && scoredClusters.length) {
    store.upsertClusters(scoredClusters, { viewKind: 'cluster' });
  }

  return {
    collectedItems: collectedItems.length,
    deduplicatedCount,
    clustersUpserted: scoredClusters.length,
    burstTerms,
    sources: sourceResults,
    dryRun,
    at: atIso
  };
}

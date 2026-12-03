import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { startTestServer } from '../helpers/test-server.mjs';
import {
  defaultEntityIndex,
  expandBilingualQuery,
  extractFeatures,
  tokenizeForFts
} from '../../server/events/tokenizer.mjs';
import {
  computeMinHash,
  dedupAndClusterBatch,
  estimateMinHashJaccard
} from '../../server/events/dedup-cluster.mjs';
import {
  bucketStartMs,
  detectBurstTerms,
  scoreEventCluster
} from '../../server/events/burst-score.mjs';
import { createEventsStore } from '../../server/events/store.mjs';
import { detectLeaderboardChanges, runEventsIngest } from '../../server/events/ingest.mjs';

test('1. bilingual tokenizer preserves model versions and expands 英伟达 -> nvidia', () => {
  const seg = tokenizeForFts('刚刚：OpenAI 发布 GPT-5.2 与 DeepSeek-R1 对比评测', defaultEntityIndex);
  assert.ok(seg.includes('gpt-5.2'));
  assert.ok(seg.includes('deepseek-r1'));
  assert.ok(seg.includes('openai'));

  const q = expandBilingualQuery('英伟达', defaultEntityIndex);
  assert.ok(q.matchedEntityIds.includes('nvidia'));
  assert.ok(q.terms.includes('nvidia'));
  assert.ok(q.terms.includes('nvda'));
  assert.ok(q.ftsQuery.includes('"nvidia"'));
});

test('2. MinHash + LSH folds near-duplicate reposts without merging distinct events', () => {
  const sig1 = computeMinHash('OpenAI launches GPT-5.2 with faster reasoning and lower API pricing for developers');
  const sig2 = computeMinHash('OpenAI launches GPT-5.2 with faster reasoning and lower API pricing for all developers');
  const sig3 = computeMinHash('TSMC announces 2nm wafer capacity expansion in Arizona fab for 2027');

  assert.ok(estimateMinHashJaccard(sig1, sig2) >= 0.70);
  assert.ok(estimateMinHashJaccard(sig1, sig3) < 0.25);

  const nowIso = new Date().toISOString();
  const { clusters, deduplicatedCount } = dedupAndClusterBatch([
    { sourceId: 's1', sourceName: 'Site A', domain: 'a.com', tier: 2, lang: 'en', title: 'OpenAI launches GPT-5.2 with faster reasoning and lower API pricing for developers', summary: 'OpenAI launches GPT-5.2 with faster reasoning and lower API pricing for developers.', url: 'https://a.com/1', publishedAt: nowIso },
    { sourceId: 's2', sourceName: 'Site B', domain: 'b.com', tier: 2, lang: 'en', title: 'OpenAI launches GPT-5.2 with faster reasoning and lower API pricing for developers', summary: 'OpenAI launches GPT-5.2 with faster reasoning and lower API pricing for developers.', url: 'https://b.com/1', publishedAt: nowIso },
    { sourceId: 's3', sourceName: 'Site C', domain: 'c.com', tier: 2, lang: 'en', title: 'TSMC announces 2nm wafer capacity expansion in Arizona fab', summary: 'TSMC expands 2nm production.', url: 'https://c.com/2', publishedAt: nowIso }
  ], [], defaultEntityIndex);

  assert.equal(clusters.length, 2);
  assert.equal(deduplicatedCount, 1);
});

test('3. 48h Single-Pass merges bilingual reports on same event and elects Tier 1 officialUrl', () => {
  const nowIso = new Date().toISOString();
  const { clusters } = dedupAndClusterBatch([
    {
      sourceId: 'qbitai',
      sourceName: '量子位',
      domain: 'qbitai.com',
      tier: 2,
      lang: 'zh',
      title: '重磅：OpenAI 正式发布 GPT-5.2 推理模型',
      summary: 'OpenAI 今日推出 GPT-5.2，支持更强推理能力。',
      url: 'https://www.qbitai.com/gpt52',
      publishedAt: nowIso
    },
    {
      sourceId: 'openai-blog',
      sourceName: 'OpenAI Official Blog',
      domain: 'openai.com',
      tier: 1,
      lang: 'en',
      title: 'Introducing GPT-5.2 for complex reasoning',
      summary: 'OpenAI releases GPT-5.2 today.',
      url: 'https://openai.com/index/gpt-5-2',
      publishedAt: nowIso
    }
  ], [], defaultEntityIndex);

  assert.equal(clusters.length, 1);
  assert.equal(clusters[0].officialUrl, 'https://openai.com/index/gpt-5-2');
  assert.ok(!clusters[0].title.startsWith('重磅'));
});

test('4. Z-Score burst detector catches OOV new term across >= 3 distinct domains', () => {
  const nowMs = Date.now();
  const curB = bucketStartMs(nowMs);
  const rows = [];
  for (let i = 1; i <= 10; i++) {
    rows.push({ term: 'novacore', bucket_ts: curB - i * 4 * 3600 * 1000, count: 0, distinct_domains: 0 });
  }
  rows.push({ term: 'novacore', bucket_ts: curB, count: 8, distinct_domains: 4 });

  const bursts = detectBurstTerms(rows, curB);
  assert.equal(bursts.length, 1);
  assert.equal(bursts[0].term, 'novacore');
  assert.ok(bursts[0].zScore >= 3.0);
});

test('5. 5-signal ImpactScore: domain dedup, benchmark Top3 bonus, and noise penalty', () => {
  const nowIso = new Date().toISOString();
  const spamSources = Array.from({ length: 5 }, (_, i) => ({
    sourceId: 'spam',
    domain: 'same-spam.com',
    tier: 2,
    lang: 'en',
    publishedAt: nowIso,
    url: `https://same-spam.com/${i}`
  }));
  const diverseSources = [
    { sourceId: 's1', domain: 'openai.com', tier: 1, lang: 'en', publishedAt: nowIso, url: 'https://openai.com/1' },
    { sourceId: 's2', domain: 'qbitai.com', tier: 2, lang: 'zh', publishedAt: nowIso, url: 'https://qbitai.com/1' },
    { sourceId: 's3', domain: 'techcrunch.com', tier: 2, lang: 'en', publishedAt: nowIso, url: 'https://techcrunch.com/1' }
  ];

  const spamScore = scoreEventCluster({
    title: 'OpenAI event',
    summary: 'OpenAI',
    category: 'application',
    entities: ['openai'],
    versions: [],
    noiseFlags: ['hiring', 'conference_promo'],
    sources: spamSources,
    publishedAt: nowIso,
    latestAt: nowIso
  }, defaultEntityIndex, []);

  const goodScore = scoreEventCluster({
    title: 'OpenAI 发布 GPT-5.2 登顶 LiveBench #1',
    summary: 'OpenAI releases GPT-5.2',
    category: 'benchmark',
    entities: ['openai', 'gpt5'],
    versions: ['gpt-5.2'],
    noiseFlags: [],
    officialUrl: 'https://openai.com/1',
    sources: diverseSources,
    publishedAt: nowIso,
    latestAt: nowIso
  }, defaultEntityIndex, [{ term: 'gpt-5.2', zScore: 4.5 }]);

  assert.ok(goodScore.impactScore > spamScore.impactScore + 30);
  assert.equal(goodScore.grade, 'S');
  assert.ok(spamScore.scoreBreakdown.noise > 0);

  const delta = detectLeaderboardChanges(
    {
      rankings: [{
        id: 'rk_livebench',
        sourceId: 'livebench',
        metricName: 'LiveBench',
        entries: [
          { sourceModelName: 'Model-New', modelId: 'm-new', score: 92, sourceRank: 1 },
          { sourceModelName: 'Model-A', modelId: 'm-a', score: 90, sourceRank: 2 },
          { sourceModelName: 'Model-B', modelId: 'm-b', score: 88, sourceRank: 3 }
        ]
      }]
    },
    { livebench: ['Model-A', 'Model-B', 'Model-C'] }
  );
  assert.equal(delta.signals.length, 1);
  assert.equal(delta.signals[0].category, 'benchmark');
  assert.ok(delta.signals[0].title.includes('Model-New'));
});

test('6. SQLite FTS5 BM25F + RRF search, filters, and FTS5 injection safety', () => {
  const dir = mkdtempSync(join(tmpdir(), 'mijie-events-db-'));
  const store = createEventsStore({ dbPath: join(dir, 'events.sqlite') });
  try {
    const nowIso = new Date().toISOString();
    store.upsertClusters([
      {
        id: 'evt_nvda_1',
        title: 'NVIDIA unveils Blackwell Ultra B300 GPU architecture',
        summary: 'NVIDIA introduces next-gen AI chip.',
        category: 'compute',
        grade: 'S',
        impactScore: 92,
        hotRank: 92,
        publishedAt: nowIso,
        latestAt: nowIso,
        officialUrl: 'https://blogs.nvidia.com/b300',
        isBurst: true,
        burstTerms: ['b300'],
        scoreBreakdown: { auth: 95, diversity: 80, velocity: 85, signal: 95, noise: 0 },
        entities: ['nvidia', 'b200-gb200'],
        sources: [{ sourceId: 'nvidia-ai-blog', sourceName: 'NVIDIA', domain: 'blogs.nvidia.com', tier: 1, lang: 'en', title: 'NVIDIA B300', summary: 'GPU', url: 'https://blogs.nvidia.com/b300', publishedAt: nowIso }]
      },
      {
        id: 'evt_ds_2',
        title: 'DeepSeek 开源推理模型更新',
        summary: 'DeepSeek 发布新版本',
        category: 'open-source',
        grade: 'A',
        impactScore: 76,
        hotRank: 76,
        publishedAt: nowIso,
        latestAt: nowIso,
        officialUrl: null,
        isBurst: false,
        burstTerms: [],
        scoreBreakdown: { auth: 75, diversity: 60, velocity: 50, signal: 80, noise: 0 },
        entities: ['deepseek'],
        sources: [{ sourceId: 'qbitai', sourceName: '量子位', domain: 'qbitai.com', tier: 2, lang: 'zh', title: 'DeepSeek 开源', summary: 'DeepSeek', url: 'https://qbitai.com/ds', publishedAt: nowIso }]
      }
    ]);

    const zhSearch = store.searchEvents({ q: '英伟达' });
    assert.equal(zhSearch.items.length, 1);
    assert.equal(zhSearch.items[0].id, 'evt_nvda_1');

    const filtered = store.searchEvents({ grade: 'S', officialOnly: '1', category: 'compute' });
    assert.equal(filtered.items.length, 1);

    // Malicious / malformed FTS5 operators must never throw
    for (const bad of ['"unclosed', 'NEAR/5 * ( )', 'OR AND NOT ::: ^^^ ---', 'nvidia" OR (title:*)']) {
      const res = store.searchEvents({ q: bad });
      assert.ok(Array.isArray(res.items));
    }
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('7. HTTP /api/public/events, /:id, /feed/major-events.xml (XML escaping), and /api/public/timeline compatibility', async (t) => {
  const s = await startTestServer();
  t.after(s.stop);

  const store = createEventsStore({ dbPath: join(s.paths.dir, 'events.sqlite') });
  const nowIso = new Date().toISOString();
  store.upsertClusters([{
    id: 'evt_xml_test',
    title: 'Test <Script> & "Quotes" AI Launch',
    summary: 'Summary with <tag> & special chars',
    category: 'model',
    grade: 'S',
    impactScore: 90,
    hotRank: 90,
    publishedAt: nowIso,
    latestAt: nowIso,
    officialUrl: 'https://openai.com/test',
    isBurst: false,
    burstTerms: [],
    scoreBreakdown: { auth: 95, diversity: 70, velocity: 70, signal: 90, noise: 0 },
    entities: ['openai'],
    sources: [{ sourceId: 'openai-blog', sourceName: 'OpenAI', domain: 'openai.com', tier: 1, lang: 'en', title: 'Test <Script>', summary: 'Summary', url: 'https://openai.com/test', publishedAt: nowIso }]
  }]);
  store.close();

  const { baseUrl } = s;

  const listRes = await fetch(`${baseUrl}/api/public/events?q=${encodeURIComponent('"OR*')}`);
  assert.equal(listRes.status, 200);
  const listData = await listRes.json();
  assert.ok(Array.isArray(listData.items));

  const detailRes = await fetch(`${baseUrl}/api/public/events/evt_xml_test`);
  assert.equal(detailRes.status, 200);
  const detailData = await detailRes.json();
  assert.equal(detailData.item.id, 'evt_xml_test');

  const rssRes = await fetch(`${baseUrl}/feed/major-events.xml`);
  assert.equal(rssRes.status, 200);
  assert.ok(rssRes.headers.get('content-type').includes('application/rss+xml'));
  const xml = await rssRes.text();
  assert.ok(xml.includes('&lt;Script&gt; &amp; &quot;Quotes&quot;'));

  const tlRes = await fetch(`${baseUrl}/api/public/timeline`);
  assert.equal(tlRes.status, 200);
  const tlData = await tlRes.json();
  assert.ok(Array.isArray(tlData.items));
});

test('8. incremental ingest does not double-count token_buckets on repeat runs and flash excludes history', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mijie-events-incr-'));
  const store = createEventsStore({ dbPath: join(dir, 'events.sqlite') });
  const contentPath = join(dir, 'content-store.json');
  try {
    const nowIso = new Date().toISOString();
    writeFileSync(contentPath, JSON.stringify({
      contentSchemaVersion: 1,
      news: [{
        id: 'n1',
        sourceId: 'qbitai',
        canonicalUrl: 'https://www.qbitai.com/2026/12/repeat-test.html',
        displayTitle: 'NVIDIA 发布新一代推理芯片',
        summary: 'NVIDIA 发布新一代推理芯片，支持更高吞吐。',
        publishedAt: nowIso,
        fetchedAt: nowIso,
        published: true,
        originalLanguage: 'zh'
      }],
      rankings: []
    }));

    await runEventsIngest({ store, contentPath, skipRemote: true });
    const firstRows = store.getRecentBucketRows();
    const nvdaFirst = firstRows.find((r) => r.term === 'nvidia')?.count || 0;
    assert.equal(nvdaFirst, 1);

    // Repeat ingest of identical news item must NOT increment token_buckets again
    await runEventsIngest({ store, contentPath, skipRemote: true });
    const secondRows = store.getRecentBucketRows();
    const nvdaSecond = secondRows.find((r) => r.term === 'nvidia')?.count || 0;
    assert.equal(nvdaSecond, 1);

    // History item must NOT appear in view=flash
    store.upsertClusters([{
      id: 'hist_1950',
      title: 'Turing 1950 Paper',
      summary: 'History',
      category: 'research',
      grade: 'S',
      impactScore: 90,
      hotRank: 20,
      publishedAt: '1950-10-01T00:00:00.000Z',
      latestAt: '1950-10-01T00:00:00.000Z',
      officialUrl: null,
      entities: [],
      sources: [{ sourceId: 'hist', sourceName: 'Hist', domain: 'oup.com', tier: 1, lang: 'en', title: 'Turing', summary: 'H', url: 'https://oup.com/1', publishedAt: '1950-10-01T00:00:00.000Z' }]
    }], { viewKind: 'history' });

    const flash = store.searchEvents({ view: 'flash' });
    assert.ok(!flash.items.some((x) => x.id === 'hist_1950'));
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

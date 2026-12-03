import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { buildPresentStories } from '../../server/content/present-stories.mjs';
import { createEventsStore } from '../../server/events/store.mjs';
import { startTestServer } from '../helpers/test-server.mjs';

test('1. buildPresentStories selects 3 deduplicated channels with fallback and strips rawSnippet', () => {
  const dir = mkdtempSync(join(tmpdir(), 'mijie-present-'));
  const eventStore = createEventsStore({ dbPath: join(dir, 'events.sqlite') });
  try {
    const now = Date.now();
    const nowIso = new Date(now).toISOString();
    eventStore.upsertClusters([{
      id: 'evt_break_1',
      title: 'DeepSeek 发布新推理模型',
      summary: 'DeepSeek 发布新推理模型，提升长上下文推理能力。',
      category: 'model',
      grade: 'S',
      impactScore: 91,
      hotRank: 91,
      publishedAt: nowIso,
      latestAt: nowIso,
      officialUrl: 'https://deepseek.com/1',
      entities: ['deepseek'],
      sources: [{ sourceId: 's1', sourceName: 'DeepSeek', domain: 'deepseek.com', tier: 1, lang: 'zh', title: 'DeepSeek', summary: 'S', url: 'https://deepseek.com/1', publishedAt: nowIso }]
    }]);

    const contentSnapshot = {
      news: [
        {
          id: 'n_life',
          sourceId: 'sspai',
          canonicalUrl: 'https://sspai.com/post/1',
          displayTitle: '用 AI 效率工具整理日常消费与办公文档',
          summary: '介绍如何用 AI 助手自动整理日常账单与会议纪要。',
          publishedAt: nowIso,
          published: true,
          sourceImage: { src: '/api/public/news-media/a.png', width: 800, height: 600 },
          extracted: { lead: '导读', rawSnippet: 'SECRET_RAW_SNIPPET' }
        },
        {
          id: 'n_ind',
          sourceId: 'qbitai',
          canonicalUrl: 'https://qbitai.com/post/2',
          displayTitle: '英伟达新一代算力芯片量产进展',
          summary: '台积电与英伟达推进新一代数据中心芯片量产。',
          publishedAt: nowIso,
          published: true,
          sourceImage: { src: '/api/public/news-media/b.png', width: 800, height: 600 }
        }
      ]
    };

    const res = buildPresentStories({ contentSnapshot, eventStore, now });
    assert.equal(res.stories.length, 3);
    const ids = new Set(res.stories.map((s) => s.id));
    assert.equal(ids.size, 3);
    assert.ok(!JSON.stringify(res).includes('SECRET_RAW_SNIPPET'));
    assert.ok(!JSON.stringify(res).includes('微短剧'));
    assert.ok(res.breakingEvents.length >= 1);
  } finally {
    eventStore.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('2. GET /api/public/present-stories returns 200 with no-store', async (t) => {
  const s = await startTestServer();
  t.after(s.stop);

  const res = await fetch(`${s.baseUrl}/api/public/present-stories`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  const data = await res.json();
  assert.ok(Array.isArray(data.stories));
  assert.ok(Array.isArray(data.breakingEvents));
});

test('3. Global defensive copy regression guard (excluding trades)', () => {
  const forbidden = /不代表|不等于|仅供参考|不构成投资建议|请核对原文|未覆盖所有|待核验/;
  const root = join(import.meta.dirname, '../..');
  const offenders = [];

  function walk(dir) {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) {
        if (e.name !== 'trades' && e.name !== 'dist' && e.name !== 'node_modules') walk(p);
      } else if (/\.(js|mjs|json)$/.test(e.name) && !p.endsWith('trades.js') && e.name !== 'README.json') {
        const txt = readFileSync(p, 'utf8');
        if (forbidden.test(txt)) offenders.push(p);
      }
    }
  }

  walk(join(root, 'src'));
  walk(join(root, 'server'));
  walk(join(root, 'config'));
  assert.deepEqual(offenders, []);
});

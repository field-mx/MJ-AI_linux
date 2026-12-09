import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { buildPresentStories, getUsableLandscapeCover } from '../../server/content/present-stories.mjs';
import { createEventsStore } from '../../server/events/store.mjs';
import { renderLearnExperience } from '../../src/pages/learn-experience.js';
import { renderLearnCapital } from '../../src/modules/learn-market.js';
import { renderPresentStories } from '../../src/modules/learn-present-stories.js';

const FIXED_NOW = Date.parse('2026-12-09T06:00:00.000Z'); // 14:00 Asia/Shanghai
const TODAY_ISO = '2026-12-09T03:00:00.000Z'; // 11:00 Asia/Shanghai
const YESTERDAY_ISO = '2026-12-07T08:00:00.000Z'; // 2 days ago

test('1. buildPresentStories prefers today news over historical news and deduplicates 3 channels', () => {
  const res = buildPresentStories({
    now: FIXED_NOW,
    contentSnapshot: {
      news: [
        {
          id: 'old_life',
          canonicalUrl: 'https://example.com/old-life',
          displayTitle: '历史办公效率 AI 指南',
          summary: '去年发布的 AI 办公写作与日常效率工具深度评测报告。',
          publishedAt: YESTERDAY_ISO,
          published: true,
          sourceImage: { src: '/api/public/news-media/old.png', width: 960, height: 600 }
        },
        {
          id: 'today_life',
          canonicalUrl: 'https://example.com/today-life',
          displayTitle: '今日消费级 AI 写作与办公助手更新',
          summary: '今天发布的日常办公写作效率应用，支持多端文档协同。',
          publishedAt: TODAY_ISO,
          published: true,
          extracted: { rawSnippet: 'SECRET_RAW_SNIPPET_SHOULD_NOT_LEAK' },
          sourceImage: { src: '/api/public/news-media/today.png', width: 1200, height: 675 }
        },
        {
          id: 'today_ind',
          canonicalUrl: 'https://example.com/today-ind',
          displayTitle: '工信部发布国产大模型算力产业政策',
          summary: '推动国内 AI 算力基础设施与国产芯片产业规模化落地。',
          publishedAt: TODAY_ISO,
          published: true,
          sourceImage: { src: '/api/public/news-media/ind.png', width: 1000, height: 560 }
        },
        {
          id: 'today_res',
          canonicalUrl: 'https://arxiv.org/abs/2612.00001',
          sourceId: 'arxiv-cs-lg',
          displayTitle: 'Scaling Test-Time Compute for Reasoning Models',
          summary: 'arXiv 热门推理模型论文，系统分析测试时计算扩展规律。',
          publishedAt: TODAY_ISO,
          published: true
        }
      ]
    }
  });

  assert.equal(res.stories.length, 3);
  assert.equal(res.stories[0].id, 'today_life');
  assert.equal(res.stories[1].id, 'today_ind');
  assert.equal(res.stories[1].channelName, '全球 AI 产业与政策');
  assert.equal(res.stories[2].id, 'today_res');
  assert.equal(new Set(res.stories.map((s) => s.id)).size, 3);
  assert.ok(!JSON.stringify(res).includes('SECRET_RAW_SNIPPET_SHOULD_NOT_LEAK'));
});

test('2. industry channel prioritizes domestic AI policy/industry over global when both exist today, and falls back to global', () => {
  const withDomestic = buildPresentStories({
    now: FIXED_NOW,
    contentSnapshot: {
      news: [
        {
          id: 'global_ind',
          canonicalUrl: 'https://example.com/global-ind',
          displayTitle: 'EU AI Act enforcement timeline update and NVIDIA chip supply',
          summary: 'Global AI regulation and chip market update.',
          publishedAt: TODAY_ISO,
          published: true,
          sourceImage: { src: '/api/public/news-media/g.png', width: 960, height: 540 }
        },
        {
          id: 'domestic_ind',
          canonicalUrl: 'https://example.com/domestic-ind',
          displayTitle: '发改委与工信部联合推进国产算力与大模型产业政策',
          summary: '支持国内芯片与大模型企业在重点行业规模化应用。',
          publishedAt: '2026-12-09T01:00:00.000Z',
          published: true,
          sourceImage: { src: '/api/public/news-media/cn.png', width: 960, height: 540 }
        }
      ]
    }
  });
  const indStory = withDomestic.stories.find((s) => s.channelId === 'industry');
  assert.equal(indStory?.id, 'domestic_ind');

  const globalOnly = buildPresentStories({
    now: FIXED_NOW,
    contentSnapshot: {
      news: [
        {
          id: 'global_ind_only',
          canonicalUrl: 'https://example.com/global-ind-only',
          displayTitle: 'Global semiconductor export policy and AI enterprise market',
          summary: 'Global AI industry policy update.',
          publishedAt: TODAY_ISO,
          published: true,
          sourceImage: { src: '/api/public/news-media/g2.png', width: 960, height: 540 }
        }
      ]
    }
  });
  const indFallback = globalOnly.stories.find((s) => s.channelId === 'industry');
  assert.equal(indFallback?.id, 'global_ind_only');
});

test('3. research channel prioritizes ICML/ICLR/NeurIPS over arXiv, falls back to arXiv, filters portrait covers, and emits paper_typography', () => {
  const dir = mkdtempSync(join(tmpdir(), 'mijie-v024-'));
  const eventStore = createEventsStore({ dbPath: join(dir, 'events.sqlite') });
  try {
    // Portrait cover must be rejected
    assert.equal(getUsableLandscapeCover({ sourceImage: { src: '/img/tall.png', width: 893, height: 1263 } }), null);
    assert.equal(getUsableLandscapeCover({ sourceImage: { src: '/img/small.png', width: 320, height: 200 } }), null);
    assert.ok(getUsableLandscapeCover({ sourceImage: { src: '/img/wide.png', width: 960, height: 540 } }));

    // Conference beats arXiv
    const confRes = buildPresentStories({
      now: FIXED_NOW,
      eventStore,
      contentSnapshot: {
        news: [
          {
            id: 'arxiv_1',
            sourceId: 'arxiv-cs-lg',
            canonicalUrl: 'https://arxiv.org/abs/2612.11111',
            displayTitle: 'New Diffusion Transformer Paper on arXiv',
            summary: 'Preprint on diffusion transformers for high-resolution synthesis.',
            publishedAt: TODAY_ISO,
            published: true
          },
          {
            id: 'neurips_1',
            sourceId: 'openreview',
            canonicalUrl: 'https://example.com/neurips-best-paper',
            displayTitle: 'NeurIPS 2026 最佳论文与 Oral 录用率统计公布',
            summary: '本届 NeurIPS 投稿数量创新高，Best Paper 聚焦推理与对齐。',
            publishedAt: '2026-12-09T01:30:00.000Z',
            published: true,
            sourceImage: { src: '/api/public/news-media/portrait.png', width: 600, height: 900 }
          }
        ]
      }
    });
    const resConf = confRes.stories.find((s) => s.channelId === 'research');
    assert.equal(resConf?.id, 'neurips_1');
    assert.equal(resConf?.presentation, 'paper_typography');
    assert.equal(resConf?.cover, null);
    assert.match(resConf?.topicBadge || '', /NeurIPS/);

    // No conference -> arXiv fallback with paper_typography
    const arxivRes = buildPresentStories({
      now: FIXED_NOW,
      eventStore,
      contentSnapshot: {
        news: [
          {
            id: 'arxiv_only',
            sourceId: 'arxiv-cs-ai',
            canonicalUrl: 'https://arxiv.org/abs/2612.22222',
            displayTitle: 'Efficient Attention Kernel on Modern Accelerators',
            summary: 'arXiv cs.AI 热门论文，提出面向现代加速器的高效注意力算子。',
            publishedAt: TODAY_ISO,
            published: true
          }
        ]
      }
    });
    const resArxiv = arxivRes.stories.find((s) => s.channelId === 'research');
    assert.equal(resArxiv?.id, 'arxiv_only');
    assert.equal(resArxiv?.presentation, 'paper_typography');
    assert.equal(resArxiv?.cover, null);
    assert.match(resArxiv?.topicBadge || '', /arXiv/);
  } finally {
    eventStore.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('4. Frontend templates remove figure-1, unicorns tab, breaking bar, and source footer; render banner & paper_typography safely', () => {
  const pastHtml = renderLearnExperience({
    section: 'past',
    failed: [],
    timeline: { items: [], chartItems: [], dailyItems: [] },
    landscape: { locations: [], conferences: [], stories: [], valuations: { listed: { points: [] }, privateCompanies: [] } }
  }, { section: 'past' }, {});
  assert.ok(!pastHtml.includes('learn-capital-overview'));
  assert.ok(!pastHtml.includes('资本如何押注 AI 公司'));
  const bannerPos = pastHtml.indexOf('data-present-stories-root');
  const majorHeadingPos = pastHtml.indexOf('id="major-events-heading"');
  assert.ok(bannerPos !== -1 && majorHeadingPos !== -1 && bannerPos < majorHeadingPos);
  assert.ok(pastHtml.includes('data-events-view="history" aria-pressed="true"'));
  assert.ok(pastHtml.includes('<div data-events-history-panel>'));
  assert.equal((pastHtml.match(/>AI 大事件</g) || []).length, 1);
  assert.ok(!pastHtml.includes('纯算法多源聚簇'));
  assert.ok(!pastHtml.includes('AI 历史里程碑与年份演化'));

  const presentHtml = renderLearnExperience({
    section: 'present',
    failed: [],
    companies: { items: [] },
    landscape: { locations: [], conferences: [], stories: [] }
  }, { section: 'present' }, {});
  assert.ok(!presentHtml.includes('data-present-stories-root'));

  const capitalHtml = renderLearnCapital();
  assert.ok(capitalHtml.includes('核心行情'));
  assert.ok(capitalHtml.includes('IPO 动态'));
  assert.ok(!capitalHtml.includes('独角兽估值'));
  assert.ok(!capitalHtml.includes('learn-market-tab-unicorns'));

  const bannerHtml = renderPresentStories({
    breakingEvents: [{ id: 'evt1', grade: 'S', title: 'Should Not Render' }],
    stories: [
      {
        id: 's_life',
        channelId: 'life',
        channelName: 'AI 与日常生活',
        topicBadge: 'AI 与日常生活',
        presentation: 'banner_image',
        kind: 'news',
        title: '消费级 AI 助手新体验',
        summary: '日常办公效率提升',
        sourceName: '少数派',
        publishedAt: TODAY_ISO,
        cover: { src: '/assets/portal/source-images/learn-life-editorial.svg', width: 960, height: 600, alt: 'cover' }
      },
      {
        id: 's_res',
        channelId: 'research',
        channelName: 'AI 学术研究',
        topicBadge: 'AI 学术研究 · ICLR',
        presentation: 'paper_typography',
        kind: 'news',
        title: 'ICLR 2026 审稿均分分布与 <script>alert(1)</script> 论文标题',
        summary: '聚焦大模型推理评测。',
        sourceName: 'OpenReview',
        publishedAt: TODAY_ISO,
        cover: null
      }
    ]
  });

  assert.ok(!bannerHtml.includes('present-breaking-bar'));
  assert.ok(!bannerHtml.includes('今日 AI 大事件'));
  assert.ok(!bannerHtml.includes('原文出处'));
  assert.ok(bannerHtml.includes('learn-banner-carousel'));
  assert.ok(bannerHtml.includes('href="?view=article&amp;id=s_life&amp;returnTo=learn-present"'));
  assert.ok(bannerHtml.includes('learn-banner-card is-paper'));
  assert.ok(bannerHtml.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(!bannerHtml.includes('<script>alert(1)</script>'));
});

test('5. research channel pulls arXiv/conference events from eventStore over generic commercial model PR', () => {
  const dir = mkdtempSync(join(tmpdir(), 'mijie-v024-res-evt-'));
  const eventStore = createEventsStore({ dbPath: join(dir, 'events.sqlite') });
  try {
    const now = Date.parse(TODAY_ISO);
    const yesterdayIso = new Date(now - 24 * 3600 * 1000).toISOString();
    eventStore.upsertClusters([
      {
        id: 'evt_arxiv_paper_1',
        title: 'A Self-Evolving Swarm of AI Researchers for Open-Ended Optimization',
        summary: 'We study multi-agent scientific discovery loops on mathematical benchmarks.',
        category: 'research',
        grade: 'B',
        impactScore: 55,
        hotRank: 40,
        publishedAt: yesterdayIso,
        latestAt: yesterdayIso,
        officialUrl: 'https://arxiv.org/abs/2612.08441',
        arxivIds: ['2612.08441'],
        entities: ['agent'],
        sources: [{ sourceId: 'arxiv-cs-ai', sourceName: 'arXiv cs.AI', domain: 'arxiv.org', tier: 1, lang: 'en', title: 'A Self-Evolving Swarm', summary: 'S', url: 'https://arxiv.org/abs/2612.08441', publishedAt: yesterdayIso }]
      }
    ]);

    const res = buildPresentStories({
      now,
      eventStore,
      contentSnapshot: {
        news: [
          {
            id: 'generic_pr',
            sourceId: 'infoq-rss',
            canonicalUrl: 'https://infoq.cn/article/generic-voice-model',
            displayTitle: '【技术开放麦】语音大模型商业落地专访',
            summary: '分享企业语音大模型商业化实践经验。',
            publishedAt: TODAY_ISO,
            published: true,
            sourceImage: { src: '/api/public/news-media/pr.webp', width: 1600, height: 900 }
          }
        ]
      }
    });

    const research = res.stories.find((s) => s.channelId === 'research');
    assert.equal(research?.id, 'evt_arxiv_paper_1');
    assert.equal(research?.presentation, 'paper_typography');
    assert.equal(research?.cover, null);
    assert.equal(research?.topicBadge, 'AI 学术研究 · arXiv');
  } finally {
    eventStore.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

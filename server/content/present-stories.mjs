import { isTemplateSummary } from './article-extract.mjs';

const CHANNELS = [
  {
    id: 'life',
    name: 'AI 与日常生活',
    keywords: /生活|消费|办公|效率|写作|视频|短剧|图像|语音|教育|健康|旅行|助手|App|Copilot|Sora|Veo|Kling|Midjourney|NotebookLM/i,
    fallbackCover: {
      src: 'assets/portal/source-images/learn-life-editorial.svg',
      width: 960,
      height: 600,
      alt: 'AI 与日常生活栏目封面',
      kind: 'editorial_cover',
      owned: true,
      credit: '觅解 AI 栏目封面'
    }
  },
  {
    id: 'industry',
    name: '政策与产业',
    keywords: /政策|产业|监管|法案|融资|IPO|估值|芯片|算力|晶圆|NVIDIA|英伟达|台积电|华为|企业|市场|Agent|智能体|编程/i,
    fallbackCover: {
      src: 'assets/portal/source-images/learn-info-editorial.svg',
      width: 960,
      height: 600,
      alt: '政策与产业栏目封面',
      kind: 'editorial_cover',
      owned: true,
      credit: '觅解 AI 栏目封面'
    }
  },
  {
    id: 'research',
    name: '学术与研究',
    keywords: /论文|arXiv|研究|学术|数学|科学|蛋白|基准|评测|SOTA|Benchmark|OpenAI|DeepMind|Anthropic|DeepSeek|Qwen|模型|推理/i,
    fallbackCover: {
      src: 'assets/portal/source-images/learn-math-overview.png',
      width: 893,
      height: 1263,
      alt: '学术与研究栏目封面',
      kind: 'editorial_cover',
      owned: true,
      credit: '觅解 AI 栏目封面'
    }
  }
];

function hasUsableCover(news) {
  const src = news?.sourceImage?.src || news?.coverImageUrl || news?.cover?.src;
  return Boolean(src && typeof src === 'string');
}

function projectNewsStory(channel, n) {
  const cover = n.sourceImage?.src
    ? { src: n.sourceImage.src, width: n.sourceImage.width || 800, height: n.sourceImage.height || 600, alt: n.displayTitle, kind: 'source_image', credit: n.sourceImage.credit || n.authorName || '公开来源' }
    : n.coverImageUrl
      ? { src: n.coverImageUrl, width: 800, height: 600, alt: n.displayTitle, kind: 'source_image', credit: n.authorName || '公开来源' }
      : channel.fallbackCover;

  return {
    id: n.id,
    channelId: channel.id,
    channelName: channel.name,
    kind: 'news',
    title: n.aiBrief?.tldr ? (n.displayTitle || n.originalTitle) : (n.displayTitle || n.originalTitle),
    summary: n.aiBrief?.tldr || n.extracted?.lead || n.summary || '',
    sourceName: n.authorName || n.sourceId || '公开来源',
    publishedAt: n.publishedAt || n.fetchedAt || new Date().toISOString(),
    canonicalUrl: n.canonicalUrl,
    cover,
    target: { view: 'article', id: n.id, returnTo: 'learn-present' }
  };
}

function projectEventStory(channel, evt) {
  return {
    id: evt.id,
    channelId: channel.id,
    channelName: channel.name,
    kind: 'event',
    title: evt.title,
    summary: evt.summary || evt.title,
    sourceName: evt.sources?.[0]?.sourceName || 'AI 大事件',
    publishedAt: evt.latestAt || evt.publishedAt || new Date().toISOString(),
    canonicalUrl: evt.officialUrl || evt.sources?.[0]?.url || '',
    cover: channel.fallbackCover,
    target: { view: 'learn', section: 'past', event: evt.id }
  };
}

export function buildPresentStories({ contentSnapshot, eventStore, now = Date.now() } = {}) {
  const cutoff14d = now - 14 * 86400000;
  const allNews = (contentSnapshot?.news || [])
    .filter((n) => n && n.published !== false && n.canonicalUrl && (n.displayTitle || n.originalTitle))
    .sort((a, b) => String(b.publishedAt || b.fetchedAt || '').localeCompare(String(a.publishedAt || a.fetchedAt || '')));

  const recentImagedNews = allNews.filter((n) => {
    const ms = Date.parse(n.publishedAt || n.fetchedAt || '');
    return Number.isFinite(ms) && ms >= cutoff14d && hasUsableCover(n) && !isTemplateSummary(n.aiBrief?.tldr || n.extracted?.lead || n.summary || '');
  });

  const usedIds = new Set();
  const usedUrls = new Set();
  const stories = [];

  let cachedEvents = null;
  const getEvents = () => {
    if (cachedEvents !== null) return cachedEvents;
    try {
      cachedEvents = eventStore?.searchEvents({ view: 'clusters', sort: 'hot', limit: 20 })?.items || [];
    } catch {
      cachedEvents = [];
    }
    return cachedEvents;
  };

  for (const ch of CHANNELS) {
    // 1. Primary: recent 14d imaged news matching channel keywords
    let picked = recentImagedNews.find((n) => !usedIds.has(n.id) && !usedUrls.has(n.canonicalUrl) && ch.keywords.test(`${n.displayTitle || ''} ${n.summary || ''}`));
    if (picked) {
      usedIds.add(picked.id);
      usedUrls.add(picked.canonicalUrl);
      stories.push(projectNewsStory(ch, picked));
      continue;
    }

    // 2. Fallback 1: events.sqlite matching channel keywords
    const evt = getEvents().find((e) => !usedIds.has(e.id) && ch.keywords.test(`${e.title || ''} ${e.summary || ''}`));
    if (evt) {
      usedIds.add(evt.id);
      if (evt.officialUrl) usedUrls.add(evt.officialUrl);
      stories.push(projectEventStory(ch, evt));
      continue;
    }

    // 3. Fallback 2: any remaining imaged news
    const anyNews = allNews.find((n) => !usedIds.has(n.id) && !usedUrls.has(n.canonicalUrl) && hasUsableCover(n));
    if (anyNews) {
      usedIds.add(anyNews.id);
      usedUrls.add(anyNews.canonicalUrl);
      stories.push(projectNewsStory(ch, anyNews));
      continue;
    }

    // 4. Final fallback: any event
    const anyEvt = getEvents().find((e) => !usedIds.has(e.id));
    if (anyEvt) {
      usedIds.add(anyEvt.id);
      stories.push(projectEventStory(ch, anyEvt));
    }
  }

  // Breaking events ticker: top 5 S/A grade events (or top hot events if < 5)
  let breaking = [];
  try {
    breaking = eventStore?.searchEvents({ view: 'clusters', grade: 'SA', sort: 'latest', limit: 5 })?.items || [];
    if (breaking.length < 5) {
      const more = eventStore?.searchEvents({ view: 'clusters', sort: 'hot', limit: 5 })?.items || [];
      const seen = new Set(breaking.map((b) => b.id));
      for (const m of more) {
        if (!seen.has(m.id)) {
          breaking.push(m);
          seen.add(m.id);
          if (breaking.length >= 5) break;
        }
      }
    }
  } catch {
    breaking = [];
  }

  return {
    updatedAt: new Date(now).toISOString(),
    stories,
    breakingEvents: breaking.slice(0, 5).map((e) => ({
      id: e.id,
      title: e.title,
      grade: e.grade,
      impactScore: e.impactScore,
      category: e.category,
      publishedAt: e.latestAt || e.publishedAt
    }))
  };
}

import { isTemplateSummary } from './article-extract.mjs';

const SHANGHAI_OFFSET_MS = 8 * 3600 * 1000;
const DAY_MS = 86400 * 1000;

const CHINA_KEYWORDS = /中国|国内|国产|工信部|网信办|发改委|国务院|科技部|教育部|北京|上海|深圳|杭州|粤港澳|算力网|东数西算|华为|昇腾|Ascend|寒武纪|海光|沐曦|摩尔线程|壁仞|昆仑芯|阿里|阿里云|通义|Qwen|字节|豆包|腾讯|混元|百度|文心|DeepSeek|深度求索|智谱|GLM|月之暗面|Kimi|MiniMax|阶跃星辰|百川|零一万物|商汤|科大讯飞|宇树|智元|A股|科创板|港股|央行|证监会/i;

const CONFERENCE_KEYWORDS = /\b(?:ICML|ICLR|NeurIPS|NIPS|OpenReview)\b/i;
const CONFERENCE_STAGE_KEYWORDS = /投稿|截稿|submission|abstract|审稿|评分|均分|平均分|score|rating|rebuttal|录用|接收|acceptance|accept|reject|最佳论文|best\s*paper|outstanding\s*paper|oral|spotlight|poster|奖项|award/i;
const ARXIV_KEYWORDS = /\barXiv\b|arxiv\.org|预印本|preprint/i;

const CHANNELS = [
  {
    id: 'life',
    name: 'AI 与日常生活',
    keywords: /生活|消费|办公|效率|写作|视频|音视频|图像|语音|教育|健康|旅行|助手|App|Copilot|Sora|Veo|Kling|Midjourney|NotebookLM|创作|日常|家居|学习|医疗|诊疗/i,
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
    name: '全球 AI 产业与政策',
    keywords: /政策|产业|监管|法案|融资|IPO|估值|芯片|算力|晶圆|NVIDIA|英伟达|台积电|华为|企业|市场|Agent|智能体|编程|大模型|部委|国产|policy|regulation|semiconductor|chip|compute|funding|valuation|enterprise|market|antitrust|tariff/i,
    fallbackCover: {
      src: 'assets/portal/source-images/learn-info-editorial.svg',
      width: 960,
      height: 600,
      alt: '全球 AI 产业与政策栏目封面',
      kind: 'editorial_cover',
      owned: true,
      credit: '觅解 AI 栏目封面'
    }
  },
  {
    id: 'research',
    name: 'AI 学术研究',
    keywords: /论文|arXiv|研究|学术|数学|科学|蛋白|基准|评测|SOTA|Benchmark|ICML|ICLR|NeurIPS|NIPS|OpenReview|Best\s*Paper|最佳论文|Oral|Spotlight/i,
    fallbackCover: null
  }
];

function shanghaiDayStartMs(now) {
  const shanghaiNow = new Date(now + SHANGHAI_OFFSET_MS);
  return Date.UTC(shanghaiNow.getUTCFullYear(), shanghaiNow.getUTCMonth(), shanghaiNow.getUTCDate()) - SHANGHAI_OFFSET_MS;
}

function buildTimeCutoffs(now) {
  return [
    shanghaiDayStartMs(now),
    now - 3 * DAY_MS,
    now - 7 * DAY_MS,
    now - 14 * DAY_MS,
    -Infinity
  ];
}

function itemTimestampMs(item) {
  return Date.parse(item?.publishedAt || item?.latestAt || item?.fetchedAt || '');
}

function newsSearchText(n) {
  return `${n.displayTitle || ''} ${n.originalTitle || ''} ${n.aiBrief?.tldr || ''} ${n.extracted?.lead || ''} ${n.summary || ''} ${n.authorName || ''} ${n.sourceId || ''}`;
}

function eventSearchText(evt) {
  const entities = Array.isArray(evt.entities) ? evt.entities.join(' ') : '';
  return `${evt.title || ''} ${evt.summary || ''} ${entities}`;
}

function isArxivItem(item) {
  if (!item) return false;
  if (Array.isArray(item.arxivIds) && item.arxivIds.length > 0) return true;
  if (/^arxiv/i.test(String(item.sourceId || ''))) return true;
  if (/arxiv\.org/i.test(String(item.canonicalUrl || item.officialUrl || ''))) return true;
  if (Array.isArray(item.sources) && item.sources.some((s) => /^arxiv/i.test(String(s?.sourceId || '')) || /arxiv\.org/i.test(String(s?.url || '')))) return true;
  const text = `${item.displayTitle || item.originalTitle || item.title || ''} ${item.summary || ''}`;
  return ARXIV_KEYWORDS.test(text);
}

function detectResearchBadge(item) {
  const text = `${item.displayTitle || item.originalTitle || item.title || ''} ${item.summary || ''} ${item.sourceId || ''} ${item.canonicalUrl || ''} ${Array.isArray(item.entities) ? item.entities.join(' ') : ''}`;
  if (/\bNeurIPS\b|\bNIPS\b/i.test(text)) return 'AI 学术研究 · NeurIPS';
  if (/\bICLR\b/i.test(text)) return 'AI 学术研究 · ICLR';
  if (/\bICML\b/i.test(text)) return 'AI 学术研究 · ICML';
  if (/\bOpenReview\b/i.test(text)) return 'AI 学术研究 · OpenReview';
  if (isArxivItem(item)) return 'AI 学术研究 · arXiv';
  return 'AI 学术研究';
}

export function getUsableLandscapeCover(item) {
  if (!item) return null;
  const img = item.sourceImage?.src ? item.sourceImage : (item.cover?.src ? item.cover : null);
  const title = item.displayTitle || item.originalTitle || item.title || '';
  if (img?.src && typeof img.src === 'string') {
    const w = Number(img.width);
    const h = Number(img.height);
    if (Number.isFinite(w) && w > 0 && Number.isFinite(h) && h > 0) {
      if (w >= 400 && h >= 200 && w / h >= 1.15) {
        return {
          src: img.src,
          width: w,
          height: h,
          alt: title,
          kind: 'source_image',
          credit: img.credit || item.authorName || '公开来源'
        };
      }
      return null;
    }
    if (/portrait|vertical|tall|mobile-screenshot|9x16|3x4/i.test(img.src)) return null;
    return {
      src: img.src,
      width: 960,
      height: 600,
      alt: title,
      kind: 'source_image',
      credit: img.credit || item.authorName || '公开来源'
    };
  }
  if (item.coverImageUrl && typeof item.coverImageUrl === 'string') {
    if (/portrait|vertical|tall|mobile-screenshot|9x16|3x4/i.test(item.coverImageUrl)) return null;
    return {
      src: item.coverImageUrl,
      width: 960,
      height: 600,
      alt: title,
      kind: 'source_image',
      credit: item.authorName || '公开来源'
    };
  }
  return null;
}

function projectNewsStory(channel, n, { topicBadge } = {}) {
  const landscapeCover = getUsableLandscapeCover(n);
  const cover = landscapeCover || channel.fallbackCover || null;
  const presentation = channel.id === 'research' && !landscapeCover ? 'paper_typography' : 'banner_image';
  const summary = n.aiBrief?.tldr || n.extracted?.lead || n.summary || '';

  return {
    id: n.id,
    channelId: channel.id,
    channelName: channel.name,
    topicBadge: topicBadge || channel.name,
    presentation,
    kind: 'news',
    title: n.displayTitle || n.originalTitle,
    summary,
    sourceName: n.authorName || n.sourceId || '公开来源',
    publishedAt: n.publishedAt || n.fetchedAt || new Date().toISOString(),
    canonicalUrl: n.canonicalUrl,
    cover,
    target: { view: 'article', id: n.id, returnTo: 'learn-present' }
  };
}

function projectEventStory(channel, evt, { topicBadge } = {}) {
  const landscapeCover = getUsableLandscapeCover(evt);
  const cover = landscapeCover || channel.fallbackCover || null;
  const presentation = channel.id === 'research' && !landscapeCover ? 'paper_typography' : 'banner_image';

  return {
    id: evt.id,
    channelId: channel.id,
    channelName: channel.name,
    topicBadge: topicBadge || channel.name,
    presentation,
    kind: 'event',
    title: evt.title,
    summary: evt.summary || evt.title,
    sourceName: evt.sources?.[0]?.sourceName || 'AI 大事件',
    publishedAt: evt.latestAt || evt.publishedAt || new Date().toISOString(),
    canonicalUrl: evt.officialUrl || evt.sources?.[0]?.url || '',
    cover,
    target: { view: 'learn', section: 'past', event: evt.id }
  };
}

function pickFromCandidates({ newsList, eventList, usedIds, usedUrls, cutoff, predicate, preferLandscape = true }) {
  const newsMatches = newsList.filter((n) => {
    if (usedIds.has(n.id) || usedUrls.has(n.canonicalUrl)) return false;
    const ms = itemTimestampMs(n);
    if (!Number.isFinite(ms) || ms < cutoff) return false;
    return predicate(n, 'news');
  });

  if (newsMatches.length) {
    const picked = preferLandscape
      ? (newsMatches.find((n) => getUsableLandscapeCover(n) !== null) || newsMatches[0])
      : newsMatches[0];
    return { type: 'news', item: picked };
  }

  const eventMatches = eventList.filter((evt) => {
    if (usedIds.has(evt.id)) return false;
    if (evt.officialUrl && usedUrls.has(evt.officialUrl)) return false;
    const ms = itemTimestampMs(evt);
    if (cutoff > -Infinity && (!Number.isFinite(ms) || ms < cutoff)) return false;
    return predicate(evt, 'event');
  });

  if (eventMatches.length) {
    return { type: 'event', item: eventMatches[0] };
  }

  return null;
}

function pickLifeStory(ch, { newsList, eventList, usedIds, usedUrls, cutoffs }) {
  for (const cutoff of cutoffs) {
    const hit = pickFromCandidates({
      newsList,
      eventList,
      usedIds,
      usedUrls,
      cutoff,
      preferLandscape: true,
      predicate: (item, type) => !isArxivItem(item) && ch.keywords.test(type === 'news' ? newsSearchText(item) : eventSearchText(item))
    });
    if (hit) return hit;
  }
  return null;
}

function pickIndustryStory(ch, { newsList, eventList, usedIds, usedUrls, cutoffs }) {
  const isIndustry = (item, type) => !isArxivItem(item) && ch.keywords.test(type === 'news' ? newsSearchText(item) : eventSearchText(item));
  const isDomestic = (item, type) => CHINA_KEYWORDS.test(type === 'news' ? newsSearchText(item) : eventSearchText(item));

  // 1. Today domestic -> 2. Today global
  const todayCutoff = cutoffs[0];
  const todayDomestic = pickFromCandidates({
    newsList, eventList, usedIds, usedUrls, cutoff: todayCutoff, preferLandscape: true,
    predicate: (item, type) => isDomestic(item, type) && isIndustry(item, type)
  });
  if (todayDomestic) return todayDomestic;

  const todayGlobal = pickFromCandidates({
    newsList, eventList, usedIds, usedUrls, cutoff: todayCutoff, preferLandscape: true,
    predicate: isIndustry
  });
  if (todayGlobal) return todayGlobal;

  // 3. Recent domestic (3d -> 7d -> 14d) -> 4. Recent global (3d -> 7d -> 14d)
  const recentCutoffs = cutoffs.slice(1, 4);
  for (const cutoff of recentCutoffs) {
    const recentDomestic = pickFromCandidates({
      newsList, eventList, usedIds, usedUrls, cutoff, preferLandscape: true,
      predicate: (item, type) => isDomestic(item, type) && isIndustry(item, type)
    });
    if (recentDomestic) return recentDomestic;
  }
  for (const cutoff of recentCutoffs) {
    const recentGlobal = pickFromCandidates({
      newsList, eventList, usedIds, usedUrls, cutoff, preferLandscape: true,
      predicate: isIndustry
    });
    if (recentGlobal) return recentGlobal;
  }

  // 5. All-time domestic -> global
  const allDomestic = pickFromCandidates({
    newsList, eventList, usedIds, usedUrls, cutoff: -Infinity, preferLandscape: true,
    predicate: (item, type) => isDomestic(item, type) && isIndustry(item, type)
  });
  if (allDomestic) return allDomestic;

  return pickFromCandidates({
    newsList, eventList, usedIds, usedUrls, cutoff: -Infinity, preferLandscape: true,
    predicate: isIndustry
  });
}

function pickResearchStory(ch, { newsList, eventList, usedIds, usedUrls, cutoffs }) {
  const textOf = (item, type) => (type === 'news' ? newsSearchText(item) : eventSearchText(item));
  const recentCutoffs = cutoffs.slice(0, 4); // today -> 3d -> 7d -> 14d

  // Tier 1: AI top conferences (ICML/ICLR/NeurIPS/OpenReview) across today -> 14d before falling back to arXiv
  for (const cutoff of recentCutoffs) {
    const confStageHit = pickFromCandidates({
      newsList, eventList, usedIds, usedUrls, cutoff, preferLandscape: true,
      predicate: (item, type) => {
        const txt = textOf(item, type);
        return CONFERENCE_KEYWORDS.test(txt) && CONFERENCE_STAGE_KEYWORDS.test(txt);
      }
    });
    if (confStageHit) return confStageHit;

    const confHit = pickFromCandidates({
      newsList, eventList, usedIds, usedUrls, cutoff, preferLandscape: true,
      predicate: (item, type) => CONFERENCE_KEYWORDS.test(textOf(item, type))
    });
    if (confHit) return confHit;
  }

  // Tier 2: Hot/latest arXiv AI papers fallback across today -> all
  for (const cutoff of cutoffs) {
    const arxivHit = pickFromCandidates({
      newsList, eventList, usedIds, usedUrls, cutoff, preferLandscape: true,
      predicate: (item) => isArxivItem(item)
    });
    if (arxivHit) return arxivHit;
  }

  // Tier 3: All-time top conference hit
  const allConfHit = pickFromCandidates({
    newsList, eventList, usedIds, usedUrls, cutoff: -Infinity, preferLandscape: true,
    predicate: (item, type) => CONFERENCE_KEYWORDS.test(textOf(item, type))
  });
  if (allConfHit) return allConfHit;

  // Tier 4: General academic research keywords
  for (const cutoff of cutoffs) {
    const generalHit = pickFromCandidates({
      newsList, eventList, usedIds, usedUrls, cutoff, preferLandscape: true,
      predicate: (item, type) => ch.keywords.test(textOf(item, type))
    });
    if (generalHit) return generalHit;
  }
  return null;
}

export function buildPresentStories({ contentSnapshot, eventStore, now = Date.now() } = {}) {
  const cutoffs = buildTimeCutoffs(now);
  const allNews = (contentSnapshot?.news || [])
    .filter((n) => n && n.published !== false && n.canonicalUrl && (n.displayTitle || n.originalTitle))
    .sort((a, b) => String(b.publishedAt || b.fetchedAt || '').localeCompare(String(a.publishedAt || a.fetchedAt || '')));

  const cleanNews = allNews.filter((n) => !isTemplateSummary(n.aiBrief?.tldr || n.extracted?.lead || n.summary || ''));
  const newsPool = cleanNews.length ? cleanNews : allNews;

  let eventList = [];
  try {
    const hotEvents = eventStore?.searchEvents({ view: 'clusters', sort: 'hot', limit: 30 })?.items || [];
    const researchEvents = eventStore?.searchEvents({ view: 'clusters', category: 'research', sort: 'latest', limit: 30 })?.items || [];
    const latestEvents = eventStore?.searchEvents({ view: 'clusters', sort: 'latest', limit: 30 })?.items || [];
    const seenEvt = new Set();
    for (const evt of [...researchEvents, ...hotEvents, ...latestEvents]) {
      if (evt?.id && !seenEvt.has(evt.id)) {
        seenEvt.add(evt.id);
        eventList.push(evt);
      }
    }
    eventList.sort((a, b) => String(b.latestAt || b.publishedAt || '').localeCompare(String(a.latestAt || a.publishedAt || '')));
  } catch {
    eventList = [];
  }

  const usedIds = new Set();
  const usedUrls = new Set();
  const slotResults = new Array(CHANNELS.length).fill(null);

  const claimMatch = (ch, match) => {
    usedIds.add(match.item.id);
    if (match.type === 'news') {
      usedUrls.add(match.item.canonicalUrl);
      const topicBadge = ch.id === 'research' ? detectResearchBadge(match.item) : ch.name;
      return projectNewsStory(ch, match.item, { topicBadge });
    }
    if (match.item.officialUrl) usedUrls.add(match.item.officialUrl);
    const topicBadge = ch.id === 'research' ? detectResearchBadge(match.item) : ch.name;
    return projectEventStory(ch, match.item, { topicBadge });
  };

  // Pass 1: channel-specific selection so one channel never steals another channel's domain match
  for (let i = 0; i < CHANNELS.length; i++) {
    const ch = CHANNELS[i];
    let match = null;
    if (ch.id === 'life') {
      match = pickLifeStory(ch, { newsList: newsPool, eventList, usedIds, usedUrls, cutoffs });
    } else if (ch.id === 'industry') {
      match = pickIndustryStory(ch, { newsList: newsPool, eventList, usedIds, usedUrls, cutoffs });
    } else if (ch.id === 'research') {
      match = pickResearchStory(ch, { newsList: newsPool, eventList, usedIds, usedUrls, cutoffs });
    }
    if (match) slotResults[i] = claimMatch(ch, match);
  }

  // Pass 2: general fallback only for channels that still have no match
  for (let i = 0; i < CHANNELS.length; i++) {
    if (slotResults[i]) continue;
    const ch = CHANNELS[i];
    const match = pickFromCandidates({
      newsList: allNews, eventList, usedIds, usedUrls, cutoff: -Infinity, preferLandscape: true,
      predicate: () => true
    });
    if (match) slotResults[i] = claimMatch(ch, match);
  }

  const stories = slotResults.filter(Boolean);

  // Breaking events ticker: preserved in API for backward compatibility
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

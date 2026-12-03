import { decodePathParam } from '../security/http-guard.mjs';
import { invalid } from '../domain/task-category.mjs';

function escapeXml(value = '') {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function parseNonNegInt(raw, fallback, max) {
  if (raw === null || raw === undefined || raw === '') return fallback;
  if (!/^\d+$/.test(String(raw))) throw invalid('分页参数无效');
  const n = Number(raw);
  if (!Number.isSafeInteger(n) || n < 0 || n > max) throw invalid('分页参数超出范围');
  return n;
}

export async function handleEvents(req, res, url, { eventsStore, timelineConfig, contentPath, sendJson }) {
  if (url.pathname === '/feed/major-events.xml') {
    if (req.method !== 'GET') throw invalid('仅支持 GET 请求', 405);
    eventsStore.ensureBootstrapped({ timelineConfig, contentPath });
    const items = eventsStore.getRssEvents({ days: 30, limit: 30 });
    const origin = process.env.PUBLIC_SITE_URL ? new URL(process.env.PUBLIC_SITE_URL).origin : `${url.protocol}//${url.host}`;
    const rssItems = items.map((item) => {
      const link = `${origin}/?view=learn&section=past&event=${encodeURIComponent(item.id)}`;
      const pubDate = new Date(Date.parse(item.latestAt || item.publishedAt) || Date.now()).toUTCString();
      const desc = `[${item.grade}级 · ${Math.round(item.impactScore)}分] ${item.summary}${item.officialUrl ? ` 官方出处: ${item.officialUrl}` : ''}`;
      return `    <item>
      <title>${escapeXml(item.title)}</title>
      <link>${escapeXml(link)}</link>
      <guid isPermaLink="false">${escapeXml(item.id)}</guid>
      <pubDate>${escapeXml(pubDate)}</pubDate>
      <category>${escapeXml(item.category)}</category>
      <description>${escapeXml(desc)}</description>
    </item>`;
    }).join('\n');

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>觅解 AI · AI 大事件精选</title>
    <link>${escapeXml(`${origin}/?view=learn&section=past`)}</link>
    <description>纯算法聚簇与 5 信号评分筛选的近 30 天 S/A 级 AI 大事件</description>
    <language>zh-cn</language>
${rssItems}
  </channel>
</rss>`;
    res.writeHead(200, {
      'content-type': 'application/rss+xml; charset=utf-8',
      'cache-control': 'public, max-age=300'
    });
    res.end(xml);
    return true;
  }

  if (url.pathname === '/api/public/events') {
    if (req.method !== 'GET') throw invalid('仅支持 GET 请求', 405);
    eventsStore.ensureBootstrapped({ timelineConfig, contentPath });
    const limit = Math.max(1, parseNonNegInt(url.searchParams.get('limit'), 20, 50));
    const offset = parseNonNegInt(url.searchParams.get('offset'), 0, 5000);
    const view = url.searchParams.get('view') || 'clusters';
    const grade = url.searchParams.get('grade') || 'all';
    const category = url.searchParams.get('category') || 'all';
    const officialOnly = url.searchParams.get('officialOnly') || '0';
    const window = url.searchParams.get('window') || 'all';
    const entity = (url.searchParams.get('entity') || '').trim();
    const sort = url.searchParams.get('sort') || '';
    const q = (url.searchParams.get('q') || '').slice(0, 120);

    const result = eventsStore.searchEvents({
      q, view, grade, category, officialOnly, window, entity, sort, limit, offset
    });
    sendJson(res, 200, result);
    return true;
  }

  const detailMatch = url.pathname.match(/^\/api\/public\/events\/([^/]+)$/);
  if (detailMatch) {
    if (req.method !== 'GET') throw invalid('仅支持 GET 请求', 405);
    eventsStore.ensureBootstrapped({ timelineConfig, contentPath });
    const id = decodePathParam(detailMatch[1], '事件编号无效');
    const item = eventsStore.getEventById(id);
    if (!item) throw invalid('未找到该大事件', 404);
    sendJson(res, 200, { item });
    return true;
  }

  return false;
}

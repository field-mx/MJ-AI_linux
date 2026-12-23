import { lookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', mdash: '—', ndash: '–', hellip: '…' };
const privateNet = new BlockList();
for (const subnet of ['0.0.0.0/8','10.0.0.0/8','100.64.0.0/10','127.0.0.0/8','169.254.0.0/16',
  '172.16.0.0/12','192.0.0.0/24','192.0.2.0/24','192.88.99.0/24','192.168.0.0/16','198.18.0.0/15',
  '198.51.100.0/24','203.0.113.0/24','224.0.0.0/3','168.63.129.16/32']) {
  const [ip, bits] = subnet.split('/');
  privateNet.addSubnet(ip, Number(bits));
}

function decodeHtml(value = '') {
  return String(value)
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp|mdash|ndash|hellip);/gi, (_, key) => {
      if (key[0] !== '#') return ENTITIES[key.toLowerCase()] || '';
      const n = key[1].toLowerCase() === 'x' ? parseInt(key.slice(2), 16) : Number(key.slice(1));
      return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
    });
}

function stripTags(html = '') {
  return decodeHtml(html)
    .replace(/<(script|style|noscript|svg|nav|header|footer|aside|form)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const BOILERPLATE_RE = /^(?:关注我们|扫码关注|长按识别|微信号|版权所有|未经授权|转载请联系|点击查看原文|阅读原文|原文链接|推荐阅读|相关阅读|延伸阅读|责任编辑|编辑：|作者：|来源：|本文来自|免责声明|Copyright|All rights reserved)/i;
const MEDIA_BYLINE_RE = /(?:发自\s+\S+|公众号\s*[A-Za-z0-9_\u4e00-\u9fa5-]+|(?:量子位|机器之心|新智元|36氪|InfoQ|极客公园|品玩|钛媒体|澎湃新闻)\s*[|｜]|(?:作者|编辑|整理|题图来自|封面来自|出品)\s*[|｜：:])/;
function isNoiseText(text) {
  if (BOILERPLATE_RE.test(text)) return true;
  if (text.length <= 160 && MEDIA_BYLINE_RE.test(text)) return true;
  return false;
}

export function isTemplateSummary(text = '') {
  const s = String(text || '').trim();
  if (s.length < 20) return true;
  return /^(?:这篇报道围绕|Hugging Face 官方技术资讯|点击查看原文|来源：[^\n]{1,40}。)/.test(s);
}

export function cleanRssSummary(raw = '', maxLen = 220) {
  return stripTags(raw)
    .replace(/查看全文.*$/g, '')
    .replace(/点击查看原文.*$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function scoreSentence(sentence) {
  let score = 0;
  if (/\d+(?:\.\d+)?%|\d{2,}|倍|亿|万|MB|GB|TB|token|ms|fps/i.test(sentence)) score += 3;
  if (/OpenAI|Anthropic|Claude|GPT|Gemini|DeepSeek|Qwen|Llama|Mistral|开源|发布|支持|提升|降低|基准|评测|API/i.test(sentence)) score += 2;
  if (sentence.length >= 24 && sentence.length <= 95) score += 1;
  return score;
}

const HIGHLIGHT_FLUFF_RE = /^(?:点击|关注|欢迎|本文|以上|总结|综上|总的来说|其实|当然|不得不说|众所周知|写在最后|参考资料|相关阅读)/;

function detectImplicitHeading(innerHtml, text) {
  if (!text || text.length < 4 || text.length > 44 || isNoiseText(text)) return null;
  const endsWithPeriod = /[。\.]$/.test(text);
  const isQuestionHeading = /[？?]$/.test(text) && text.length <= 36;
  if (endsWithPeriod && !isQuestionHeading) return null;

  let boldLen = 0;
  for (const m of innerHtml.matchAll(/<(strong|b)\b[^>]*>([\s\S]*?)<\/\1>/gi)) {
    boldLen += stripTags(m[2]).length;
  }
  const boldRatio = text.length ? boldLen / text.length : 0;
  const isNumberedHeader = /^(?:0\d|[1-9]\d?(?:\.\d)?[、.．\s]|[一二三四五六七八九十]+[、.．]|Part\s+\d+\b)/i.test(text) && !/[。\.；;]$/.test(text);
  if (boldRatio < 0.8 && !isNumberedHeader) return null;
  return /^\d+\.\d+/.test(text) ? 'h3' : 'h2';
}

function extractTextSegments(innerHtml) {
  const boldRe = /<(strong|b)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  if (!boldRe.test(innerHtml)) return null;
  boldRe.lastIndex = 0;
  const cleanChunk = (raw) => decodeHtml(String(raw || '').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ');
  const rawSegs = [];
  let lastIdx = 0;
  for (const m of innerHtml.matchAll(boldRe)) {
    if (m.index > lastIdx) {
      const plain = cleanChunk(innerHtml.slice(lastIdx, m.index));
      if (plain.trim()) rawSegs.push({ text: plain });
    }
    const bold = cleanChunk(m[2]);
    if (bold.trim()) rawSegs.push({ text: bold, bold: true });
    lastIdx = m.index + m[0].length;
  }
  if (lastIdx < innerHtml.length) {
    const tail = cleanChunk(innerHtml.slice(lastIdx));
    if (tail.trim()) rawSegs.push({ text: tail });
  }
  if (!rawSegs.length) return null;
  rawSegs[0].text = rawSegs[0].text.replace(/^\s+/, '');
  rawSegs[rawSegs.length - 1].text = rawSegs[rawSegs.length - 1].text.replace(/\s+$/, '');
  const merged = [];
  for (const seg of rawSegs) {
    if (!seg.text) continue;
    const prev = merged[merged.length - 1];
    if (prev && Boolean(prev.bold) === Boolean(seg.bold)) {
      prev.text += seg.text;
    } else {
      merged.push(seg.bold ? { text: seg.text, bold: true } : { text: seg.text });
    }
  }
  return merged.some(s => s.bold) ? merged : null;
}

function pickImgSrc(attrs) {
  const attrSrc = attrs.match(/\bsrc=["']([^"']+)["']/i)?.[1]?.trim() || '';
  const dataSrc = attrs.match(/\bdata-src=["']([^"']+)["']/i)?.[1]?.trim() || '';
  const dataOrig = attrs.match(/\bdata-original=["']([^"']+)["']/i)?.[1]?.trim() || '';
  const candidates = (/^https:\/\//i.test(attrSrc) && !/(?:placeholder|blank|loading|1x1|spacer)/i.test(attrSrc))
    ? [attrSrc, dataSrc, dataOrig]
    : [dataSrc, dataOrig, attrSrc];
  return candidates.find(u => /^https:\/\//i.test(u)) || '';
}

function extractBalancedTag(html, openRegex, tagName) {
  const match = openRegex.exec(html);
  if (!match) return null;
  const start = match.index + match[0].length;
  const tagRe = new RegExp(`<(\\/?)${tagName}\\b[^>]*>`, 'gi');
  tagRe.lastIndex = start;
  let depth = 1;
  let m;
  while ((m = tagRe.exec(html)) !== null) {
    if (m[1] === '/') {
      depth--;
      if (depth === 0) return html.slice(start, m.index);
    } else if (!m[0].endsWith('/>')) {
      depth++;
    }
  }
  return html.slice(start);
}

function extractJsonLdBody(html) {
  const bodies = [];
  for (const m of html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const data = JSON.parse(m[1]);
      const items = Array.isArray(data) ? data : (Array.isArray(data?.['@graph']) ? data['@graph'] : [data]);
      for (const item of items) {
        if (typeof item?.articleBody === 'string' && item.articleBody.trim().length >= 40) {
          bodies.push(item.articleBody.trim());
        }
      }
    } catch { /* Ignore invalid JSON-LD */ }
  }
  return bodies.join('\n\n');
}

function extractBlocksFromFragment(fragment, maxBlocks, maxTotalChars) {
  const blocks = [];
  const seenText = new Set();
  const seenImgs = new Set();
  let totalChars = 0;
  const blockRe = /<(h2|h3|h4|p|blockquote|ul|ol)\b[^>]*>([\s\S]*?)<\/\1>|<img\b([^>]*)>/gi;
  for (const match of fragment.matchAll(blockRe)) {
    if (blocks.length >= maxBlocks || totalChars >= maxTotalChars) break;
    const tag = match[1]?.toLowerCase();
    if (!tag) {
      const attrs = match[3] || '';
      const src = pickImgSrc(attrs);
      const alt = decodeHtml(attrs.match(/\balt=["']([^"']*)["']/i)?.[1] || '').trim();
      if (src && /^https:\/\//i.test(src) && !/(?:1x1|pixel|spacer|avatar|icon|logo|badge|qrcode|qr[-_]?code|erweima)\b/i.test(src) && !/qrcode|qr[-_]?code/i.test(alt) && !seenImgs.has(src)) {
        seenImgs.add(src);
        blocks.push({ type: 'img', src, alt: alt.slice(0, 140) });
      }
      continue;
    }
    if (tag === 'ul' || tag === 'ol') {
      const items = [...match[2].matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)]
        .map(m => stripTags(m[1]))
        .filter(t => t.length >= 4 && !isNoiseText(t));
      if (items.length) {
        blocks.push({ type: 'ul', items: items.slice(0, 30) });
        totalChars += items.join(' ').length;
      }
      continue;
    }
    const text = stripTags(match[2]);
    if (tag === 'h2' || tag === 'h3' || tag === 'h4') {
      if (text.length >= 2 && text.length <= 120 && !isNoiseText(text) && !seenText.has(text)) {
        seenText.add(text);
        blocks.push({ type: tag === 'h2' ? 'h2' : 'h3', text });
        totalChars += text.length;
      }
      continue;
    }
    if (tag === 'p') {
      const implicit = detectImplicitHeading(match[2], text);
      if (implicit && !seenText.has(text)) {
        seenText.add(text);
        blocks.push({ type: implicit, text });
        totalChars += text.length;
        continue;
      }
    }
    if (text.length >= 8 && !isNoiseText(text) && !seenText.has(text)) {
      seenText.add(text);
      const segments = extractTextSegments(match[2]);
      const block = { type: tag === 'blockquote' ? 'blockquote' : 'p', text };
      if (segments) block.segments = segments;
      blocks.push(block);
      totalChars += text.length;
    }
  }
  return { blocks, totalChars };
}

export function extractArticleFromHtml(html, { maxSnippetChars = 750, maxBlocks = 120, maxTotalChars = 30000 } = {}) {
  const extractedAt = new Date().toISOString();
  if (typeof html !== 'string' || !html.trim()) {
    return { lead: '', headings: [], highlights: [], blocks: [], rawSnippet: '', charCount: 0, extractedAt, version: 3 };
  }
  const jsonLdBody = extractJsonLdBody(html);
  const cleaned = html
    .replace(/<(script|style|noscript|svg|nav|header|footer|aside|form)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ');

  const container =
    extractBalancedTag(cleaned, /<article\b[^>]*>/i, 'article') ||
    extractBalancedTag(cleaned, /<div\b[^>]*class=["'][^"']*(?:article[-_]?content|article[-_]?body|post[-_]?content|entry[-_]?content|rich_media_content|article)[^"']*["'][^>]*>/i, 'div') ||
    extractBalancedTag(cleaned, /<main\b[^>]*>/i, 'main') ||
    cleaned;

  let { blocks, totalChars } = extractBlocksFromFragment(container, maxBlocks, maxTotalChars);
  let paraCount = blocks.filter(b => b.type === 'p' || b.type === 'blockquote').length;
  if (container !== cleaned && (paraCount < 2 || totalChars < 300)) {
    const fallback = extractBlocksFromFragment(cleaned, maxBlocks, maxTotalChars);
    const fallbackParas = fallback.blocks.filter(b => b.type === 'p' || b.type === 'blockquote').length;
    if (fallback.totalChars > totalChars || fallbackParas > paraCount) {
      blocks = fallback.blocks;
      totalChars = fallback.totalChars;
      paraCount = fallbackParas;
    }
  }
  if (paraCount < 2 && jsonLdBody) {
    const ldBlocks = jsonLdBody.split(/\r?\n+/).map(s => s.trim()).filter(s => s.length >= 8 && !BOILERPLATE_RE.test(s))
      .slice(0, maxBlocks).map(text => ({ type: 'p', text }));
    if (ldBlocks.length > paraCount) {
      blocks = ldBlocks;
      totalChars = ldBlocks.reduce((sum, b) => sum + b.text.length, 0);
    }
  }

  const headings = blocks.filter(b => b.type === 'h2' || b.type === 'h3').map(b => b.text).slice(0, 6);
  const paragraphs = blocks.filter(b => b.type === 'p' || b.type === 'blockquote').map(b => b.text);
  const lead = (paragraphs[0] || '').slice(0, 240);

  const sentences = paragraphs
    .flatMap((p) => p.split(/(?<=[。！？.!?])\s*/))
    .map((s) => s.trim())
    .filter((s) => s.length >= 16 && s.length <= 95 && !BOILERPLATE_RE.test(s) && !MEDIA_BYLINE_RE.test(s) && !HIGHLIGHT_FLUFF_RE.test(s));

  const dedupedSentences = [];
  for (const s of sentences) {
    const norm = s.toLowerCase().replace(/[\s，。、“”"'.:;!?！？]/g, '');
    if (dedupedSentences.some(prev => {
      const pNorm = prev.toLowerCase().replace(/[\s，。、“”"'.:;!?！？]/g, '');
      return pNorm.includes(norm) || norm.includes(pNorm) || (norm.length >= 12 && pNorm.slice(0, 12) === norm.slice(0, 12));
    })) continue;
    dedupedSentences.push(s);
  }

  const ranked = dedupedSentences
    .map((s, idx) => ({ s, idx, score: scoreSentence(s) }))
    .sort((a, b) => b.score - a.score || a.idx - b.idx)
    .slice(0, 3)
    .sort((a, b) => a.idx - b.idx)
    .map((x) => x.s);

  const highlights = ranked.length >= 2
    ? ranked
    : (ranked.length ? ranked : paragraphs.filter(p => !BOILERPLATE_RE.test(p) && !HIGHLIGHT_FLUFF_RE.test(p)).slice(0, 3).map((p) => p.slice(0, 95)));
  const rawSnippet = paragraphs.join(' ').slice(0, Math.min(800, Math.max(400, maxSnippetChars))).trim();

  return {
    lead,
    headings,
    highlights,
    blocks,
    rawSnippet,
    charCount: totalChars || rawSnippet.length,
    extractedAt,
    version: 3
  };
}

async function assertPublicHttpsUrl(url, skipDns = false) {
  const parsed = new URL(url);
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
    throw new Error('Rejected article URL');
  }
  if (!skipDns) {
    if (isIP(parsed.hostname)) {
      if (parsed.hostname.includes(':') || privateNet.check(parsed.hostname)) throw new Error('Rejected article host');
    } else {
      const { address } = await lookup(parsed.hostname, { family: 4 });
      if (privateNet.check(address)) throw new Error('Rejected article host');
    }
  }
  return parsed.href;
}

export async function fetchAndExtractArticle(url, { fetchImpl = fetch, signal, maxBytes = 4 * 1024 * 1024 } = {}) {
  const timeoutSignal = signal ? AbortSignal.any([signal, AbortSignal.timeout(8000)]) : AbortSignal.timeout(8000);
  let currentUrl = await assertPublicHttpsUrl(url, fetchImpl !== fetch);
  let response;
  for (let hop = 0; hop <= 3; hop++) {
    response = await fetchImpl(currentUrl, {
      redirect: 'manual',
      signal: timeoutSignal,
      headers: {
        accept: 'text/html,application/xhtml+xml',
        'user-agent': 'MijieAI-Content/1.2 (article extractor)'
      }
    });
    if (response.status >= 300 && response.status < 400) {
      await response.body?.cancel();
      const loc = response.headers.get('location');
      if (!loc || hop >= 3) throw new Error(`Article HTTP ${response.status}`);
      currentUrl = await assertPublicHttpsUrl(new URL(loc, currentUrl).href, fetchImpl !== fetch);
      continue;
    }
    break;
  }
  if (!response.ok || response.status >= 300) {
    throw new Error(`Article HTTP ${response.status}`);
  }
  if (Number(response.headers.get('content-length')) > maxBytes) {
    await response.body?.cancel();
    throw new Error('Article HTML too large');
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.byteLength;
    if (size > maxBytes) throw new Error('Article HTML too large');
    chunks.push(chunk);
  }
  const html = Buffer.concat(chunks).toString('utf8');
  return extractArticleFromHtml(html);
}

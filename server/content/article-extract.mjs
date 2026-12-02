const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', mdash: '—', ndash: '–', hellip: '…' };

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
  if (sentence.length >= 30 && sentence.length <= 160) score += 1;
  return score;
}

export function extractArticleFromHtml(html, { maxSnippetChars = 750 } = {}) {
  const extractedAt = new Date().toISOString();
  if (typeof html !== 'string' || !html.trim()) {
    return { lead: '', headings: [], highlights: [], rawSnippet: '', charCount: 0, extractedAt, version: 1 };
  }
  const cleaned = html
    .replace(/<(script|style|noscript|svg|nav|header|footer|aside|form)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ');

  const container =
    cleaned.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i)?.[1] ||
    cleaned.match(/<div\b[^>]*class=["'][^"']*(?:article[-_]?content|article[-_]?body|post[-_]?content|entry[-_]?content|article)[^"']*["'][^>]*>([\s\S]*?)<\/div>/i)?.[1] ||
    cleaned.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1] ||
    cleaned;

  const headings = [];
  const seenHeadings = new Set();
  for (const match of container.matchAll(/<h[2-4]\b[^>]*>([\s\S]*?)<\/h[2-4]>/gi)) {
    const hText = stripTags(match[1]);
    if (hText.length >= 4 && hText.length <= 60 && !BOILERPLATE_RE.test(hText) && !seenHeadings.has(hText)) {
      seenHeadings.add(hText);
      headings.push(hText);
      if (headings.length >= 6) break;
    }
  }

  const paragraphs = [];
  const seenPara = new Set();
  for (const match of container.matchAll(/<(?:p|li|blockquote)\b[^>]*>([\s\S]*?)<\/(?:p|li|blockquote)>/gi)) {
    const text = stripTags(match[1]);
    if (text.length < 25 || BOILERPLATE_RE.test(text) || seenPara.has(text)) continue;
    seenPara.add(text);
    paragraphs.push(text);
    if (paragraphs.length >= 20) break;
  }

  const lead = (paragraphs[0] || '').slice(0, 240);

  const sentences = paragraphs
    .flatMap((p) => p.split(/(?<=[。！？.!?])\s*/))
    .map((s) => s.trim())
    .filter((s) => s.length >= 20 && s.length <= 180 && !BOILERPLATE_RE.test(s));

  const ranked = [...new Set(sentences)]
    .map((s, idx) => ({ s, idx, score: scoreSentence(s) }))
    .sort((a, b) => b.score - a.score || a.idx - b.idx)
    .slice(0, 5)
    .sort((a, b) => a.idx - b.idx)
    .map((x) => x.s);

  const highlights = ranked.length ? ranked : paragraphs.slice(0, 3).map((p) => p.slice(0, 160));
  const rawSnippet = paragraphs.join(' ').slice(0, Math.min(800, Math.max(400, maxSnippetChars))).trim();

  return {
    lead,
    headings,
    highlights,
    rawSnippet,
    charCount: rawSnippet.length,
    extractedAt,
    version: 1
  };
}

export async function fetchAndExtractArticle(url, { fetchImpl = fetch, signal, maxBytes = 4 * 1024 * 1024 } = {}) {
  const parsed = new URL(url);
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
    throw new Error('Rejected article URL');
  }
  const timeoutSignal = signal ? AbortSignal.any([signal, AbortSignal.timeout(8000)]) : AbortSignal.timeout(8000);
  const response = await fetchImpl(parsed.href, {
    redirect: 'manual',
    signal: timeoutSignal,
    headers: {
      accept: 'text/html,application/xhtml+xml',
      'user-agent': 'MijieAI-Content/1.2 (article extractor)'
    }
  });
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

import { readFileSync } from 'node:fs';

const DEFAULT_ENTITIES_PATH = new URL('../../config/ai-entities.json', import.meta.url);

const CLICKBAIT_PREFIX_RE = /^(?:(?:【[^】]{1,12}】|\[[^\]]{1,12}\])\s*)*(?:刚刚|突发|重磅|深度解读|重磅发布|重磅消息|独家|快讯|热点|速报|Breaking|BREAKING|Exclusive|Update)\s*[：:|\-—]?\s*/gi;
const CJK_RUN_RE = /[\u4e00-\u9fff]+/g;
const EN_TOKEN_RE = /[a-z0-9]+(?:[._-][a-z0-9]+)*/gi;
const VERSION_RE = /\b(?:gpt-\d+(?:\.\d+)*|claude-\d+(?:\.\d+)*|deepseek-[rv]\d+(?:\.\d+)*|qwen-?\d+(?:\.\d+)*|llama-?\d+(?:\.\d+)*|gemini-?\d+(?:\.\d+)*|o[134](?:-mini)?|grok-?\d+|sora-?\d*|veo-?\d+|h100|h200|b200|gb200|b300)\b/gi;
const ARXIV_RE = /\b(?:arxiv[:/\s]*)?(\d{4}\.\d{4,5})(?:v\d+)?\b/gi;
const USD_FUNDING_RE = /\$\s*(\d+(?:\.\d+)?)\s*(billion|b|million|m)\b/gi;
const CNY_FUNDING_RE = /(\d+(?:\.\d+)?)\s*(亿|千万)\s*(?:美元|人民币|元)/g;
const NOISE_PATTERNS = [
  ['conference_promo', /大会报名|峰会报名|直播预告|限时优惠|早鸟票|免费领|课程招生|训练营/i],
  ['hiring', /招聘|诚聘|热招|校招|社招|hiring|we are hiring|join our team/i],
  ['tutorial_digest', /入门教程|保姆级教程|零基础|周报|一周精选|日报汇总|weekly digest|roundup/i],
  ['rumor', /网传|疑似|小道消息|传闻|unconfirmed|rumor/i]
];

export function loadEntityDictionary(path = DEFAULT_ENTITIES_PATH) {
  const list = JSON.parse(readFileSync(path, 'utf8'));
  return buildEntityIndex(list);
}

export function buildEntityIndex(list = []) {
  const byId = new Map();
  const aliasToEntities = new Map();
  const zhLexicon = new Set();
  let maxZhLen = 2;

  for (const entity of list) {
    if (!entity?.id) continue;
    byId.set(entity.id, entity);
    const terms = [entity.zh, entity.en, entity.ticker, ...(entity.aliases || [])].filter(Boolean);
    for (const raw of terms) {
      const norm = normalizeText(raw).toLowerCase();
      if (!norm) continue;
      if (!aliasToEntities.has(norm)) aliasToEntities.set(norm, new Set());
      aliasToEntities.get(norm).add(entity.id);
      if (/[\u4e00-\u9fff]/.test(norm)) {
        zhLexicon.add(norm);
        if (norm.length > maxZhLen) maxZhLen = norm.length;
      }
    }
  }

  return { list, byId, aliasToEntities, zhLexicon, maxZhLen: Math.min(maxZhLen, 12) };
}

export function normalizeText(text = '') {
  return String(text || '')
    .normalize('NFKC')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function stripClickbaitPrefix(title = '') {
  let out = normalizeText(title);
  for (let i = 0; i < 3; i++) {
    const next = out.replace(CLICKBAIT_PREFIX_RE, '').trim();
    if (next === out) break;
    out = next;
  }
  return out || normalizeText(title);
}

function segmentChineseMaxMatch(run, index) {
  const { zhLexicon, maxZhLen } = index;
  const fTokens = [];
  let i = 0;
  while (i < run.length) {
    let matched = '';
    for (let len = Math.min(maxZhLen, run.length - i); len >= 2; len--) {
      const sub = run.slice(i, i + len);
      if (zhLexicon.has(sub)) { matched = sub; break; }
    }
    if (matched) {
      fTokens.push(matched);
      i += matched.length;
    } else {
      if (i + 1 < run.length) fTokens.push(run.slice(i, i + 2));
      else fTokens.push(run[i]);
      i += 1;
    }
  }

  const bTokens = [];
  let j = run.length;
  while (j > 0) {
    let matched = '';
    for (let len = Math.min(maxZhLen, j); len >= 2; len--) {
      const sub = run.slice(j - len, j);
      if (zhLexicon.has(sub)) { matched = sub; break; }
    }
    if (matched) {
      bTokens.push(matched);
      j -= matched.length;
    } else {
      if (j >= 2) bTokens.push(run.slice(j - 2, j));
      else bTokens.push(run[j - 1]);
      j -= 1;
    }
  }
  bTokens.reverse();

  return [...new Set([...fTokens, ...bTokens])];
}

export function tokenizeForFts(text = '', entityIndex = defaultIndex) {
  const clean = stripClickbaitPrefix(text);
  if (!clean) return '';
  const tokens = [];
  const lower = clean.toLowerCase();

  for (const m of lower.matchAll(EN_TOKEN_RE)) {
    const tok = m[0].replace(/^[._-]+|[._-]+$/g, '');
    if (tok.length >= 2 || /^\d$/.test(tok)) tokens.push(tok);
  }
  for (const m of lower.matchAll(CJK_RUN_RE)) {
    for (const seg of segmentChineseMaxMatch(m[0], entityIndex)) {
      tokens.push(seg);
    }
  }
  return [...new Set(tokens)].join(' ');
}

export function extractFeatures(text = '', entityIndex = defaultIndex) {
  const clean = normalizeText(text);
  const lower = clean.toLowerCase();
  const entities = new Set();

  for (const [alias, ids] of entityIndex.aliasToEntities) {
    if (/^[a-z0-9._-]+$/.test(alias)) {
      if (alias.length < 2) continue;
      const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, 'i');
      if (re.test(lower)) for (const id of ids) entities.add(id);
    } else if (lower.includes(alias)) {
      for (const id of ids) entities.add(id);
    }
  }

  const versions = [...new Set([...lower.matchAll(VERSION_RE)].map((m) => m[0].toLowerCase()))];
  const arxivIds = [...new Set([...clean.matchAll(ARXIV_RE)].map((m) => m[1]))];

  let fundingUsdM = null;
  for (const m of clean.matchAll(USD_FUNDING_RE)) {
    const val = Number(m[1]);
    const unit = m[2].toLowerCase();
    const usdM = unit.startsWith('b') ? val * 1000 : val;
    if (fundingUsdM === null || usdM > fundingUsdM) fundingUsdM = usdM;
  }
  if (fundingUsdM === null) {
    for (const m of clean.matchAll(CNY_FUNDING_RE)) {
      const val = Number(m[1]);
      const isYi = m[2] === '亿';
      const isUsd = m[0].includes('美元');
      const usdM = isYi ? (isUsd ? val * 100 : val * 14) : (isUsd ? val * 10 : val * 1.4);
      if (fundingUsdM === null || usdM > fundingUsdM) fundingUsdM = Math.round(usdM * 10) / 10;
    }
  }

  const noiseFlags = NOISE_PATTERNS.filter(([, re]) => re.test(clean)).map(([flag]) => flag);

  return {
    entities: [...entities],
    versions,
    arxivIds,
    fundingUsdM,
    noiseFlags
  };
}

export function sanitizeFtsToken(token = '') {
  return String(token || '')
    .normalize('NFKC')
    .replace(/["*():^\-+~<>[\]{}\\/|!@#$%&=;,?]/g, ' ')
    .replace(/\b(?:NEAR|OR|AND|NOT)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function expandBilingualQuery(rawQuery = '', entityIndex = defaultIndex) {
  const cleaned = sanitizeFtsToken(rawQuery);
  if (!cleaned) return { ftsQuery: '', matchedEntityIds: [], terms: [] };

  const rawParts = cleaned.split(/\s+/).filter(Boolean);
  const matchedEntityIds = new Set();
  const groupExpressions = [];
  const allTerms = new Set();

  for (const part of rawParts) {
    const lowerPart = part.toLowerCase();
    const directIds = entityIndex.aliasToEntities.get(lowerPart);
    const expandedSet = new Set();

    const segs = tokenizeForFts(part, entityIndex).split(/\s+/).filter(Boolean);
    for (const s of segs) {
      const safe = sanitizeFtsToken(s);
      if (safe) expandedSet.add(safe);
    }
    const safePart = sanitizeFtsToken(part);
    if (safePart) expandedSet.add(safePart.toLowerCase());

    if (directIds) {
      for (const id of directIds) {
        matchedEntityIds.add(id);
        const ent = entityIndex.byId.get(id);
        if (!ent) continue;
        for (const alias of [ent.id, ent.zh, ent.en, ent.ticker, ...(ent.aliases || [])]) {
          const safeAlias = sanitizeFtsToken(String(alias || '')).toLowerCase();
          if (safeAlias && !safeAlias.includes(' ')) expandedSet.add(safeAlias);
        }
      }
    }

    const validGroupTerms = [...expandedSet]
      .map((t) => sanitizeFtsToken(t))
      .filter((t) => t && !t.includes(' '))
      .slice(0, 10);

    if (validGroupTerms.length) {
      for (const t of validGroupTerms) allTerms.add(t);
      groupExpressions.push(validGroupTerms.map((t) => `"${t}"`).join(' OR '));
    }
  }

  const ftsQuery = groupExpressions.length > 1
    ? groupExpressions.map((g) => `(${g})`).join(' AND ')
    : groupExpressions[0] || '';

  return {
    ftsQuery,
    matchedEntityIds: [...matchedEntityIds],
    terms: [...allTerms]
  };
}

const defaultIndex = loadEntityDictionary();
export { defaultIndex as defaultEntityIndex };

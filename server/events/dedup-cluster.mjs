import { extractFeatures, normalizeText, stripClickbaitPrefix, tokenizeForFts } from './tokenizer.mjs';

const NUM_HASHES = 64;
const NUM_BANDS = 16;
const ROWS_PER_BAND = 4;
const RELEASE_VERB_RE = /\b(?:release[sd]?|launch(?:es|ed)?|introduc(?:e|es|ed|ing)|announc(?:e|es|ed|ing)|open[- ]?sourc(?:e|ed)|weights)\b|发布|开源|推出|上线|公布/i;

function fnv1a32(str, seed = 0x811c9dc5) {
  let h = seed >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

const HASH_SEEDS = Array.from({ length: NUM_HASHES }, (_, i) => (0x9e3779b9 + i * 0x85ebca6b) >>> 0);

export function buildShingles(text = '') {
  const clean = stripClickbaitPrefix(text).toLowerCase();
  const shingles = new Set();
  const enWords = clean.match(/[a-z0-9._-]+/g) || [];
  for (let i = 0; i < enWords.length; i++) {
    shingles.add(enWords[i]);
    if (i + 1 < enWords.length) shingles.add(`${enWords[i]} ${enWords[i + 1]}`);
  }
  const cjk = clean.replace(/[^\u4e00-\u9fff]/g, '');
  for (let i = 0; i + 1 < cjk.length; i++) {
    shingles.add(cjk.slice(i, i + 2));
  }
  return shingles;
}

export function computeMinHash(text = '') {
  const shingles = buildShingles(text);
  const sig = new Uint32Array(NUM_HASHES);
  if (!shingles.size) return sig;
  sig.fill(0xffffffff);
  for (const s of shingles) {
    for (let i = 0; i < NUM_HASHES; i++) {
      const h = fnv1a32(s, HASH_SEEDS[i]);
      if (h < sig[i]) sig[i] = h;
    }
  }
  return sig;
}

export function lshBands(sig) {
  const bands = [];
  for (let b = 0; b < NUM_BANDS; b++) {
    const start = b * ROWS_PER_BAND;
    bands.push(`${b}:${sig[start]}_${sig[start + 1]}_${sig[start + 2]}_${sig[start + 3]}`);
  }
  return bands;
}

export function estimateMinHashJaccard(sigA, sigB) {
  if (!sigA || !sigB || sigA.length !== sigB.length) return 0;
  let eq = 0;
  for (let i = 0; i < sigA.length; i++) {
    if (sigA[i] === sigB[i] && sigA[i] !== 0xffffffff) eq++;
  }
  return eq / sigA.length;
}

function jaccardSet(a = [], b = []) {
  if (!a.length || !b.length) return 0;
  const setA = new Set(a);
  const setB = new Set(b);
  let inter = 0;
  for (const x of setA) if (setB.has(x)) inter++;
  const union = setA.size + setB.size - inter;
  return union ? inter / union : 0;
}

function cosineTokens(textA, textB, entityIndex) {
  const tokA = tokenizeForFts(textA, entityIndex).split(/\s+/).filter(Boolean);
  const tokB = tokenizeForFts(textB, entityIndex).split(/\s+/).filter(Boolean);
  if (!tokA.length || !tokB.length) return 0;
  const setA = new Set(tokA);
  const setB = new Set(tokB);
  let inter = 0;
  for (const t of setA) if (setB.has(t)) inter++;
  return inter / Math.sqrt(setA.size * setB.size);
}

function hasSharedHardAnchor(a, cluster) {
  const aArxiv = new Set(a.features?.arxivIds || []);
  for (const id of cluster.arxivIds || []) if (aArxiv.has(id)) return true;

  if (a.officialRefUrl && cluster.officialUrl && a.officialRefUrl === cluster.officialUrl) return true;

  const aVers = new Set(a.features?.versions || []);
  const cVers = new Set(cluster.versions || []);
  const sharedVer = [...aVers].some((v) => cVers.has(v));
  if (sharedVer) {
    const aHasVerb = RELEASE_VERB_RE.test(a.title + ' ' + (a.summary || ''));
    const cHasVerb = RELEASE_VERB_RE.test(cluster.title + ' ' + (cluster.summary || ''));
    if (aHasVerb && cHasVerb) return true;
  }
  return false;
}

export function clusterSimilarity(item, cluster, entityIndex) {
  const eSim = jaccardSet(item.features?.entities || [], cluster.entities || []);
  const bmSim = cosineTokens(`${item.title} ${item.summary || ''}`, `${cluster.title} ${cluster.summary || ''}`, entityIndex);
  const anchor = hasSharedHardAnchor(item, cluster) ? 1 : 0;
  const score = 0.40 * eSim + 0.35 * bmSim + 0.25 * anchor;
  return { score, hardMatch: anchor === 1 };
}

export function electClusterAnchor(sources = []) {
  if (!sources.length) return { title: '', summary: '', officialUrl: null };

  const tier1Official = sources
    .filter((s) => Number(s.tier) === 1 && s.url)
    .sort((a, b) => String(a.publishedAt || '').localeCompare(String(b.publishedAt || '')));
  const officialUrl = tier1Official[0]?.url || sources.find((s) => s.officialRefUrl)?.officialRefUrl || null;

  const scoredTitles = sources.map((s) => {
    const clean = stripClickbaitPrefix(s.title || '');
    const isZh = /[\u4e00-\u9fff]/.test(clean);
    const hasClickbait = clean !== normalizeText(s.title || '');
    const tierScore = Number(s.tier) === 1 ? 30 : Number(s.tier) === 2 ? 20 : 10;
    const zhScore = isZh ? 25 : 0;
    const penalty = hasClickbait ? -12 : 0;
    const lenScore = clean.length >= 12 && clean.length <= 72 ? 8 : 0;
    return { source: s, clean, rank: tierScore + zhScore + penalty + lenScore };
  });

  scoredTitles.sort((a, b) => b.rank - a.rank);
  const best = scoredTitles[0];
  const bestSummarySource = sources.find((s) => /[\u4e00-\u9fff]/.test(s.summary || '') && (s.summary || '').length >= 25) || best.source;

  return {
    title: best.clean || best.source.title,
    summary: normalizeText(bestSummarySource.summary || best.clean).slice(0, 240),
    officialUrl
  };
}

export function prepareIngestItem(raw, entityIndex) {
  const title = normalizeText(raw.title || '');
  const summary = normalizeText(raw.summary || '');
  const features = extractFeatures(`${title} ${summary}`, entityIndex);
  const sig = computeMinHash(`${title} ${summary}`);
  return {
    ...raw,
    title,
    summary,
    features,
    minHash: sig,
    lshBands: lshBands(sig)
  };
}

export function dedupAndClusterBatch(rawItems, existingClusters = [], entityIndex, { windowMs = 48 * 3600 * 1000 } = {}) {
  const clusters = existingClusters.map((c) => ({
    ...c,
    sources: [...(c.sources || [])],
    entities: [...(c.entities || [])],
    versions: [...(c.versions || [])],
    arxivIds: [...(c.arxivIds || [])]
  }));

  const seenUrls = new Set();
  const lshIndex = new Map();
  const itemPool = [];

  for (const c of clusters) {
    for (const s of c.sources) {
      if (s.url) seenUrls.add(s.url);
      if (s.minHash) {
        const idx = itemPool.push({ sig: s.minHash, cluster: c }) - 1;
        for (const band of lshBands(s.minHash)) {
          if (!lshIndex.has(band)) lshIndex.set(band, []);
          lshIndex.get(band).push(idx);
        }
      }
    }
  }

  let deduplicatedCount = 0;

  for (const raw of rawItems) {
    const item = prepareIngestItem(raw, entityIndex);
    if (!item.title || !item.url) continue;

    if (seenUrls.has(item.url)) {
      deduplicatedCount++;
      continue;
    }

    // Check LSH near-duplicate
    let duplicateTargetCluster = null;
    const candidateIdxs = new Set();
    for (const band of item.lshBands) {
      for (const idx of lshIndex.get(band) || []) candidateIdxs.add(idx);
    }
    for (const idx of candidateIdxs) {
      const candidate = itemPool[idx];
      if (estimateMinHashJaccard(item.minHash, candidate.sig) >= 0.80) {
        duplicateTargetCluster = candidate.cluster;
        break;
      }
    }

    const itemMs = Date.parse(item.publishedAt || '') || Date.now();
    seenUrls.add(item.url);

    if (duplicateTargetCluster) {
      deduplicatedCount++;
      if (!duplicateTargetCluster.sources.some((s) => s.domain === item.domain)) {
        duplicateTargetCluster.sources.push(toSourceRecord(item));
        mergeFeaturesIntoCluster(duplicateTargetCluster, item);
      }
      continue;
    }

    // 48h Single-Pass clustering
    let bestCluster = null;
    let bestScore = 0;
    for (const c of clusters) {
      const cMs = Date.parse(c.latestAt || c.publishedAt || '') || 0;
      if (Math.abs(itemMs - cMs) > windowMs) continue;
      const { score, hardMatch } = clusterSimilarity(item, c, entityIndex);
      if ((score >= 0.52 || hardMatch) && score > bestScore) {
        bestScore = score;
        bestCluster = c;
      }
    }

    if (bestCluster) {
      bestCluster.sources.push(toSourceRecord(item));
      mergeFeaturesIntoCluster(bestCluster, item);
      if (itemMs > (Date.parse(bestCluster.latestAt || '') || 0)) bestCluster.latestAt = item.publishedAt;
      if (itemMs < (Date.parse(bestCluster.publishedAt || '') || Infinity)) bestCluster.publishedAt = item.publishedAt;
      const anchor = electClusterAnchor(bestCluster.sources);
      bestCluster.title = anchor.title;
      bestCluster.summary = anchor.summary;
      bestCluster.officialUrl = anchor.officialUrl;
    } else {
      const newCluster = {
        id: item.clusterId || `evt_${fnv1a32(item.url).toString(16)}`,
        title: stripClickbaitPrefix(item.title),
        summary: item.summary.slice(0, 240),
        category: item.category || inferCategory(item),
        publishedAt: item.publishedAt,
        latestAt: item.publishedAt,
        officialUrl: Number(item.tier) === 1 ? item.url : item.officialRefUrl || null,
        sources: [toSourceRecord(item)],
        entities: [...item.features.entities],
        versions: [...item.features.versions],
        arxivIds: [...item.features.arxivIds],
        fundingUsdM: item.features.fundingUsdM,
        noiseFlags: [...item.features.noiseFlags],
        externalHeat: Number(item.externalHeat || 0)
      };
      clusters.push(newCluster);
      bestCluster = newCluster;
    }

    const poolIdx = itemPool.push({ sig: item.minHash, cluster: bestCluster }) - 1;
    for (const band of item.lshBands) {
      if (!lshIndex.has(band)) lshIndex.set(band, []);
      lshIndex.get(band).push(poolIdx);
    }
  }

  return { clusters, deduplicatedCount };
}

function toSourceRecord(item) {
  return {
    sourceId: item.sourceId,
    sourceName: item.sourceName,
    domain: item.domain,
    tier: item.tier,
    lang: item.lang || (/[\u4e00-\u9fff]/.test(item.title) ? 'zh' : 'en'),
    title: item.title,
    summary: item.summary,
    url: item.url,
    publishedAt: item.publishedAt,
    officialRefUrl: item.officialRefUrl || null,
    minHash: item.minHash
  };
}

function mergeFeaturesIntoCluster(cluster, item) {
  cluster.entities = [...new Set([...(cluster.entities || []), ...(item.features.entities || [])])];
  cluster.versions = [...new Set([...(cluster.versions || []), ...(item.features.versions || [])])];
  cluster.arxivIds = [...new Set([...(cluster.arxivIds || []), ...(item.features.arxivIds || [])])];
  if (item.features.fundingUsdM && (!cluster.fundingUsdM || item.features.fundingUsdM > cluster.fundingUsdM)) {
    cluster.fundingUsdM = item.features.fundingUsdM;
  }
  cluster.noiseFlags = [...new Set([...(cluster.noiseFlags || []), ...(item.features.noiseFlags || [])])];
  if (Number(item.externalHeat || 0) > Number(cluster.externalHeat || 0)) {
    cluster.externalHeat = Number(item.externalHeat);
  }
}

export function inferCategory(item) {
  const text = `${item.title} ${item.summary || ''}`;
  if (item.category) return item.category;
  if (/SOTA|LiveBench|LiveCodeBench|Epoch|Benchmark|排行榜|榜单/i.test(text)) return 'benchmark';
  if (/开源|Open[- ]?Source|Open[- ]?Weights|GitHub|vLLM|Ollama|Apache 2\.0/i.test(text)) return 'open-source';
  if (/GPU|NVIDIA|B200|GB200|H200|TSMC|台积电|芯片|算力|晶圆|AMD/i.test(text)) return 'compute';
  if (/融资|估值|IPO|收购|并购|亿美元|亿元|Series [A-E]/i.test(text)) return 'funding';
  if (/arXiv|论文|Paper|Theorem|研究/i.test(text)) return 'research';
  if (/发布|推出|GPT|Claude|Gemini|DeepSeek|Qwen|Llama|Grok|模型/i.test(text)) return 'model';
  return 'application';
}

const BUCKET_MS = 4 * 3600 * 1000;
const WINDOW_BUCKETS = 42; // 7 days

export function bucketStartMs(ts = Date.now()) {
  const ms = typeof ts === 'string' ? Date.parse(ts) : Number(ts);
  return Math.floor((Number.isFinite(ms) ? ms : Date.now()) / BUCKET_MS) * BUCKET_MS;
}

export function detectBurstTerms(bucketRows = [], currentBucketMs = bucketStartMs()) {
  const minBucket = currentBucketMs - (WINDOW_BUCKETS - 1) * BUCKET_MS;
  const byTerm = new Map();

  for (const row of bucketRows) {
    if (row.bucket_ts < minBucket || row.bucket_ts > currentBucketMs) continue;
    if (!byTerm.has(row.term)) {
      byTerm.set(row.term, { nowCount: 0, nowDomains: 0, historyCounts: new Map() });
    }
    const entry = byTerm.get(row.term);
    if (row.bucket_ts === currentBucketMs) {
      entry.nowCount += Number(row.count || 0);
      entry.nowDomains = Math.max(entry.nowDomains, Number(row.distinct_domains || 0));
    } else {
      entry.historyCounts.set(row.bucket_ts, (entry.historyCounts.get(row.bucket_ts) || 0) + Number(row.count || 0));
    }
  }

  const bursts = [];
  for (const [term, data] of byTerm) {
    if (data.nowDomains < 3 || data.nowCount < 3) continue;
    const vals = [];
    for (let b = minBucket; b < currentBucketMs; b += BUCKET_MS) {
      vals.push(data.historyCounts.get(b) || 0);
    }
    const mean = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
    const variance = vals.length ? vals.reduce((a, b) => a + (b - mean) ** 2, 0) / vals.length : 0;
    const std = Math.sqrt(variance);
    const zScore = (data.nowCount - mean) / Math.max(std, 1.0);
    if (zScore >= 3.0) {
      bursts.push({
        term,
        zScore: Math.round(zScore * 100) / 100,
        count: data.nowCount,
        distinctDomains: data.nowDomains
      });
    }
  }

  return bursts.sort((a, b) => b.zScore - a.zScore || b.distinctDomains - a.distinctDomains).slice(0, 12);
}

export function scoreEventCluster(cluster, entityIndex, burstTerms = [], nowMs = Date.now()) {
  const sources = cluster.sources || [];
  const uniqueDomains = new Set(sources.map((s) => s.domain).filter(Boolean));
  const nDomains = Math.max(1, uniqueDomains.size);

  // 1. Auth (0-100)
  let auth = 60;
  for (const s of sources) {
    const t = Number(s.tier);
    if (t === 1) auth = Math.max(auth, 95);
    else if (t === 3 && cluster.category === 'benchmark') auth = Math.max(auth, 80);
    else if (t === 2) auth = Math.max(auth, 75);
  }

  // 2. Diversity (0-100): deduplicated by domain + bilingual resonance + shared primary ref
  const langs = new Set(sources.map((s) => s.lang).filter(Boolean));
  const bilingualBonus = langs.has('zh') && langs.has('en') ? 18 : 0;
  const refCounts = new Map();
  for (const s of sources) {
    if (s.officialRefUrl) refCounts.set(s.officialRefUrl, (refCounts.get(s.officialRefUrl) || 0) + 1);
  }
  const sharedPrimaryBonus = [...refCounts.values()].some((c) => c >= 2) ? 12 : 0;

  // 3. Velocity (0-100)
  const firstMs = Date.parse(cluster.publishedAt || '') || nowMs;
  const earlyDomains = new Set(
    sources
      .filter((s) => {
        const ms = Date.parse(s.publishedAt || '') || firstMs;
        return ms - firstMs <= 3 * 3600 * 1000;
      })
      .map((s) => s.domain)
      .filter(Boolean)
  ).size;
  const burstSet = new Set(burstTerms.map((b) => b.term.toLowerCase()));
  const textLower = `${cluster.title} ${cluster.summary || ''}`.toLowerCase();
  const matchedBursts = [...burstSet].filter((t) => textLower.includes(t));
  const heatBonus = Math.min(25, Math.round(Number(cluster.externalHeat || 0) / 25));
  const velocity = Math.min(100, earlyDomains * 18 + (matchedBursts.length ? 22 : 0) + heatBonus);

  // 4. Signal (0-100)
  let entityBase = 35;
  for (const id of cluster.entities || []) {
    const tier = entityIndex.byId.get(id)?.tier;
    if (tier === 'S') entityBase = Math.max(entityBase, 80);
    else if (tier === 'A') entityBase = Math.max(entityBase, 65);
    else if (tier === 'B') entityBase = Math.max(entityBase, 45);
  }
  let hardBonus = 0;
  const fullText = `${cluster.title} ${cluster.summary || ''}`;
  if ((cluster.versions?.length || 0) > 0 && /发布|开源|推出|release|launch|open[- ]?source|introduc/i.test(fullText)) {
    hardBonus += 22;
  } else if (/\b(?:introducing|announcing|launching|open[- ]?sourcing|unveils?|releases?)\b|正式发布|重磅发布|重磅开源|开源大模型/i.test(fullText)) {
    hardBonus += 15;
  }
  if (cluster.category === 'benchmark' || /Top\s*3|SOTA|#1/i.test(fullText)) {
    hardBonus += 25;
  }
  if (Number(cluster.fundingUsdM || 0) >= 14 || /IPO|招股|收购|并购|亿美元融资/i.test(fullText)) {
    hardBonus += 18;
  }
  if (/Blackwell|Rubin|B200|GB200|出口管制|EU AI Act|政策|法案/i.test(fullText)) {
    hardBonus += 15;
  }
  const signal = Math.min(100, entityBase + hardBonus);
  const officialBaseline = auth >= 95 && entityBase >= 65 && hardBonus >= 15 ? 24 : auth >= 95 && entityBase >= 65 ? 14 : 0;
  const diversity = Math.min(100, Math.round(32 * Math.log(1 + nDomains) + bilingualBonus + sharedPrimaryBonus + officialBaseline));

  // 5. Noise penalty (0-45)
  let noise = 0;
  const flags = new Set(cluster.noiseFlags || []);
  if (flags.has('conference_promo')) noise += 35;
  if (flags.has('hiring')) noise += 35;
  if (flags.has('tutorial_digest')) noise += 25;
  if (flags.has('rumor') && !cluster.officialUrl) noise += 30;
  noise = Math.min(45, noise);

  const rawScore = 0.30 * auth + 0.22 * diversity + 0.18 * velocity + 0.30 * signal - noise;
  const impactScore = Math.max(0, Math.min(100, Math.round(rawScore)));
  const grade = impactScore >= 82 ? 'S' : impactScore >= 66 ? 'A' : impactScore >= 50 ? 'B' : 'archived';
  const ageHours = Math.max(0, (nowMs - (Date.parse(cluster.latestAt || cluster.publishedAt || '') || nowMs)) / 3600000);
  const hotRank = Math.round((impactScore / Math.pow(1 + 0.08 * ageHours, 1.25)) * 100) / 100;

  return {
    impactScore,
    grade,
    hotRank,
    isBurst: matchedBursts.length > 0,
    burstTerms: matchedBursts,
    scoreBreakdown: {
      auth,
      diversity,
      velocity,
      signal,
      noise
    }
  };
}

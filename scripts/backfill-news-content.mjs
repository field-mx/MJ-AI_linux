import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { emptyContent, publishContentSnapshot, validateContent } from '../server/storage/content-store.mjs';
import { withContentJobLock } from '../server/storage/content-job-lock.mjs';
import { fetchAndExtractArticle, isTemplateSummary } from '../server/content/article-extract.mjs';
import { isDeepSeekEnabled, generateNewsBriefWithDeepSeek } from '../server/content/news-deepseek.mjs';

function parseArgs(argv) {
  const args = {
    content: process.env.CONTENT_PATH || join(process.env.DATA_DIR || join(process.cwd(), 'data'), 'content-store.json'),
    limit: 20,
    useDeepseek: false,
    dryRun: false,
    delayMs: 400,
    force: false
  };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k === '--content' && argv[i + 1]) args.content = argv[++i];
    else if (k === '--limit' && argv[i + 1]) args.limit = Math.max(0, Number(argv[++i]) || 0);
    else if (k === '--delay-ms' && argv[i + 1]) args.delayMs = Math.max(0, Number(argv[++i]) || 0);
    else if (k === '--use-deepseek') args.useDeepseek = true;
    else if (k === '--dry-run') args.dryRun = true;
    else if (k === '--force') args.force = true;
  }
  return args;
}

const sleep = (ms) => (ms > 0 ? new Promise((r) => setTimeout(r, ms)) : Promise.resolve());

function readRaw(contentPath) {
  return existsSync(contentPath)
    ? validateContent(JSON.parse(readFileSync(contentPath, 'utf8')))
    : emptyContent();
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const sourcesPath = new URL('../config/content-sources.json', import.meta.url);
  const sourcesArray = JSON.parse(readFileSync(sourcesPath, 'utf8'));
  const byId = new Map((Array.isArray(sourcesArray) ? sourcesArray : []).filter((s) => s.kind === 'news' && s.enabled !== false).map((s) => [s.id, s]));

  const initial = readRaw(args.content);
  const allCandidates = (initial.news || []).filter((n) => {
    if (n.published === false || !byId.has(n.sourceId)) return false;
    const needsExtract = args.force || !n.extracted?.rawSnippet;
    const needsBrief = (args.useDeepseek && isDeepSeekEnabled()) && (args.force || !n.aiBrief);
    return needsExtract || needsBrief;
  }).sort((a, b) => String(b.publishedAt || '').localeCompare(String(a.publishedAt || '')));
  const candidates = args.limit === 0 ? allCandidates : allCandidates.slice(0, args.limit);

  const summary = { processed: candidates.length, extracted: 0, enriched: 0, skipped: 0, failed: 0, dryRun: args.dryRun };
  if (!candidates.length || args.dryRun) {
    console.log(JSON.stringify(summary));
    return;
  }

  const updates = new Map();
  for (let i = 0; i < candidates.length; i++) {
    const item = candidates[i];
    const source = byId.get(item.sourceId);
    let extracted = item.extracted || null;
    try {
      const url = new URL(item.canonicalUrl);
      const allowedHosts = source.articleHosts || source.allowedHosts || [];
      if (url.protocol === 'https:' && allowedHosts.includes(url.hostname) && (args.force || !extracted?.rawSnippet)) {
        const parsed = await fetchAndExtractArticle(url.href);
        if (parsed.rawSnippet) {
          extracted = parsed;
          summary.extracted++;
        }
      }
    } catch {
      summary.failed++;
    }

    let aiBrief = item.aiBrief || null;
    if (args.useDeepseek && isDeepSeekEnabled() && (args.force || !aiBrief) && extracted?.rawSnippet?.length >= 80) {
      const brief = await generateNewsBriefWithDeepSeek({
        title: item.originalTitle || item.displayTitle,
        rawSnippet: extracted.rawSnippet,
        headings: extracted.headings || [],
        originalLanguage: item.originalLanguage || 'zh',
        sourceName: source.name
      });
      if (brief) {
        aiBrief = brief;
        summary.enriched++;
      }
    }

    if (extracted || aiBrief) updates.set(item.id, { extracted, aiBrief });
    else summary.skipped++;

    if (i + 1 < candidates.length) await sleep(args.delayMs);
  }

  if (updates.size) {
    await withContentJobLock(args.content, async () => {
      const current = readRaw(args.content);
      const now = new Date().toISOString();
      const next = structuredClone(current);
      next.news = (current.news || []).map((n) => {
        const patch = updates.get(n.id);
        if (!patch) return n;
        const updated = { ...n };
        if (patch.extracted && (args.force || !n.extracted?.rawSnippet)) {
          updated.extracted = patch.extracted;
          if (isTemplateSummary(n.summary) && patch.extracted.lead) updated.summary = patch.extracted.lead;
        }
        if (patch.aiBrief && (args.force || !n.aiBrief)) updated.aiBrief = patch.aiBrief;
        return updated;
      });
      next.revision = Number(current.revision || 0) + 1;
      next.generatedAt = now;
      publishContentSnapshot(next, { targetPath: args.content, expectedRevision: current.revision });
    });
  }

  console.log(JSON.stringify(summary));
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});

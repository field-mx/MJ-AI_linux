import {validateAgentMatrix,saveAgentMatrix} from '../content/agent-matrix.mjs';
import { existsSync, readFileSync } from 'node:fs';
import { emptyContent, publishContentSnapshot, validateContent } from '../storage/content-store.mjs';
import { withContentJobLock } from '../storage/content-job-lock.mjs';
import { decodePathParam, requireSameOrigin } from '../security/http-guard.mjs';
import { invalid } from '../domain/task-category.mjs';
import { isDeepSeekEnabled, translateAndSummarizeWithDeepSeek } from '../content/news-deepseek.mjs';

const newsPresentation = JSON.parse(readFileSync(new URL('../../config/news-presentation.json', import.meta.url), 'utf8'));
const ALLOWED_STATUSES = new Set(['pending', 'draft', 'review', 'approved', 'withdrawn', 'rejected', 'failed']);

function readRawContentFile(contentPath) {
  return existsSync(contentPath)
    ? validateContent(JSON.parse(readFileSync(contentPath, 'utf8')))
    : emptyContent();
}

function validHttpsUrl(value) {
  try {
    const u = new URL(String(value || '').trim());
    return u.protocol === 'https:' && !u.username && !u.password ? u.href : null;
  } catch {
    return null;
  }
}

function sourceSummaryOf(news) {
  return {
    id: news.id,
    displayTitle: news.originalTitle || news.displayTitle || '',
    canonicalUrl: news.canonicalUrl || '',
    summary: news.summary || '',
    sourceSummary: news.summary || ''
  };
}

function buildRecord(news, saved) {
  const source = sourceSummaryOf(news);
  if (saved) {
    return {
      ...saved,
      id: news.id,
      source
    };
  }
  const hasEditorialInsight = Boolean(
    news.editorialInsight &&
    !/^应用看点由平台按原文主题整理/.test(news.editorialInsight) &&
    !/^先确认它能帮助哪项具体工作/.test(news.editorialInsight)
  );
  return {
    id: news.id,
    status: news.published === false ? 'withdrawn' : 'pending',
    revision: 0,
    displayTitle: news.displayTitle || '',
    capabilityHeadline: news.capabilityHeadline || '',
    summary: news.summary || '',
    insightText: hasEditorialInsight ? news.editorialInsight : '',
    entityIds: Array.isArray(news.entityIds) ? [...news.entityIds] : [],
    coverAssetId: null,
    capabilityEvidenceUrls: news.canonicalUrl ? [news.canonicalUrl] : [],
    publishedAt: null,
    updatedAt: news.lastChangedAt || news.fetchedAt || news.publishedAt || null,
    source
  };
}

function validatePatch(patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
    throw invalid('草稿提交内容格式无效');
  }
  const displayTitle = String(patch.displayTitle || '').trim();
  if (!displayTitle || displayTitle.length > 100) {
    throw invalid('中文报道标题需为 1—100 字');
  }
  const capabilityHeadline = String(patch.capabilityHeadline || '').trim();
  if (!capabilityHeadline || capabilityHeadline.length > 48) {
    throw invalid('中文能力小标题需为 1—48 字');
  }
  const summary = String(patch.summary || '').trim();
  if (summary.length < 20 || summary.length > 800) {
    throw invalid('中文摘要需为 20—800 字');
  }
  const insightText = String(patch.insightText || '').trim();
  if (insightText.length > 1500) {
    throw invalid('应用启发与限制不能超过 1500 字');
  }

  const validEntityIds = new Set((newsPresentation.productEntities || []).map((e) => e.id));
  const rawEntityIds = Array.isArray(patch.entityIds) ? patch.entityIds : [];
  const entityIds = [...new Set(rawEntityIds.map((v) => String(v || '').trim()).filter(Boolean))];
  for (const id of entityIds) {
    if (!validEntityIds.has(id)) throw invalid(`对应 AI 实体不存在：${id}`);
  }

  let coverAssetId = patch.coverAssetId ? String(patch.coverAssetId).trim() : null;
  if (coverAssetId) {
    const asset = (newsPresentation.mediaAssets || []).find((a) => a.id === coverAssetId && a.kind !== 'logo');
    if (!asset) throw invalid('所选报道配图不存在');
  }

  const rawUrls = Array.isArray(patch.capabilityEvidenceUrls) ? patch.capabilityEvidenceUrls : [];
  const capabilityEvidenceUrls = [];
  for (const raw of rawUrls) {
    const normalized = validHttpsUrl(raw);
    if (!normalized) throw invalid('能力依据网址必须为有效的 https:// 链接');
    if (!capabilityEvidenceUrls.includes(normalized)) capabilityEvidenceUrls.push(normalized);
  }
  if (!capabilityEvidenceUrls.length) {
    throw invalid('请至少填写 1 条有效的 https:// 能力依据网址');
  }

  return {
    displayTitle,
    capabilityHeadline,
    summary,
    insightText,
    entityIds,
    coverAssetId,
    capabilityEvidenceUrls
  };
}

export async function handleEditorial(req, res, url, c) {
  const path = url.pathname;
  const isAgentMatrix = path === '/api/editorial/agent-matrix';
  const isOptions = path === '/api/admin/news-options';
  const isList = path === '/api/admin/news-localizations';
  const itemMatch = /^\/api\/admin\/news-localizations\/([^/]+)$/.exec(path);
  const actionMatch = /^\/api\/admin\/news-localizations\/([^/]+)\/([a-z-]+)$/.exec(path);
  if (!isAgentMatrix && !isOptions && !isList && !itemMatch && !actionMatch) return false;

  const send = (data, status = 200) => {
    c.sendJson(res, status, data, { 'cache-control': 'no-store' });
    return true;
  };

  // All editorial routes require verified real operator privileges
  const operator = c.requireOperator(req);

  if (!['GET', 'HEAD'].includes(req.method)) {
    requireSameOrigin(req, url, c.siteOrigin, { requireJson: true, message: '内容管理操作需要来自本站' });
  }

  if (isAgentMatrix) {
    if(req.method!=='PUT')throw invalid('仅支持维护原生支持关系',405);
    const body=await c.readBody(req);
    validateAgentMatrix(body);
    // Recheck the current operator after receiving the body before publishing.
    c.requireOperator(req);
    const matrix=saveAgentMatrix(c.agentMatrixPath,body);
    return send({ok:true,updatedAt:matrix.updatedAt});
  }

  if (isOptions) {
    if (req.method !== 'GET') throw invalid('仅支持读取编辑选项', 405);
    return send({
      entities: newsPresentation.productEntities || [],
      mediaAssets: newsPresentation.mediaAssets || [],
      translationAvailable: isDeepSeekEnabled()
    });
  }

  if (isList) {
    if (req.method !== 'GET') throw invalid('仅支持读取稿件列表', 405);
    const content = c.readContent();
    const savedMap = new Map((content.newsLocalizations || []).map((entry) => [entry.id, entry]));
    const statusFilter = (url.searchParams.get('status') || '').trim();
    if (statusFilter && !ALLOWED_STATUSES.has(statusFilter)) {
      throw invalid('稿件状态筛选无效');
    }
    const page = Number(url.searchParams.get('page') || 1);
    const pageSize = Number(url.searchParams.get('limit') || 20);
    if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 50) {
      throw invalid('分页参数无效');
    }

    let items = (content.news || []).map((n) => buildRecord(n, savedMap.get(n.id)));
    if (statusFilter) {
      items = items.filter((item) => item.status === statusFilter);
    }
    items.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
    return send({
      items: items.slice((page - 1) * pageSize, page * pageSize),
      total: items.length,
      page,
      pageSize
    });
  }

  if (itemMatch) {
    const id = decodePathParam(itemMatch[1], '稿件编号编码无效');
    if (req.method === 'GET') {
      const content = c.readContent();
      const news = (content.news || []).find((n) => n.id === id);
      if (!news) throw invalid('稿件不存在', 404);
      const saved = (content.newsLocalizations || []).find((entry) => entry.id === id) || null;
      return send({ item: buildRecord(news, saved) });
    }
    if (req.method === 'PUT') {
      const body = await c.readBody(req);
      const expectedRevision = Number(body?.expectedRevision);
      if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0) {
        throw invalid('缺少有效的版本号 expectedRevision');
      }
      const cleaned = validatePatch(body.patch);
      const updated = await withContentJobLock(c.contentPath, async () => {
        const current = readRawContentFile(c.contentPath);
        const news = (current.news || []).find((n) => n.id === id);
        if (!news) throw invalid('稿件不存在', 404);
        const existingList = Array.isArray(current.newsLocalizations) ? current.newsLocalizations : [];
        const existing = existingList.find((entry) => entry.id === id) || null;
        const currentRevision = existing ? Number(existing.revision || 0) : 0;
        if (currentRevision !== expectedRevision) {
          throw invalid('稿件版本已更新，请刷新后重试', 409);
        }
        const now = new Date().toISOString();
        const nextEntry = {
          ...(existing || {}),
          id,
          ...cleaned,
          status: 'draft',
          revision: currentRevision + 1,
          updatedAt: now,
          updatedBy: operator.id,
          publishedAt: existing?.publishedAt || null
        };
        const next = structuredClone(current);
        next.newsLocalizations = existingList.filter((entry) => entry.id !== id).concat(nextEntry);
        next.revision = Number(current.revision || 0) + 1;
        next.generatedAt = now;
        publishContentSnapshot(next, { targetPath: c.contentPath, expectedRevision: current.revision });
        return buildRecord(news, nextEntry);
      });
      return send({ item: updated });
    }
    throw invalid('不支持的稿件操作', 405);
  }

  if (actionMatch) {
    if (req.method !== 'POST') throw invalid('稿件流转操作需使用 POST', 405);
    const id = decodePathParam(actionMatch[1], '稿件编号编码无效');
    const action = actionMatch[2];
    if (action === 'translate') {
      if (!isDeepSeekEnabled()) {
        throw invalid('自动翻译尚未配置，请人工填写中文内容', 501);
      }
      const snapshot = readRawContentFile(c.contentPath);
      const news = (snapshot.news || []).find((n) => n.id === id);
      if (!news) throw invalid('稿件不存在', 404);
      const translated = await translateAndSummarizeWithDeepSeek({
        title: news.originalTitle || news.displayTitle,
        rawSnippet: news.extracted?.rawSnippet || news.summary || '',
        headings: news.extracted?.headings || [],
        originalLanguage: news.originalLanguage || 'en',
        sourceName: news.sourceId || ''
      });
      if (!translated) throw invalid('自动翻译调用失败或原文摘录不足，请人工填写', 502);
      const updated = await withContentJobLock(c.contentPath, async () => {
        const current = readRawContentFile(c.contentPath);
        const target = (current.news || []).find((n) => n.id === id);
        if (!target) throw invalid('稿件不存在', 404);
        const existingList = Array.isArray(current.newsLocalizations) ? current.newsLocalizations : [];
        const existing = existingList.find((entry) => entry.id === id) || null;
        const base = buildRecord(target, existing);
        const now = new Date().toISOString();
        const nextEntry = {
          ...(existing || {}),
          id,
          displayTitle: translated.displayTitle,
          capabilityHeadline: translated.capabilityHeadline,
          summary: translated.summary,
          insightText: translated.editorialInsight || base.insightText || '',
          entityIds: base.entityIds,
          coverAssetId: base.coverAssetId,
          capabilityEvidenceUrls: base.capabilityEvidenceUrls,
          status: existing?.status === 'approved' ? 'approved' : 'draft',
          revision: Number(base.revision || 0) + 1,
          updatedAt: now,
          updatedBy: operator.id,
          publishedAt: existing?.publishedAt || null
        };
        const next = structuredClone(current);
        next.news = (current.news || []).map((n) => n.id === id ? { ...n, aiBrief: translated.aiBrief } : n);
        next.newsLocalizations = existingList.filter((entry) => entry.id !== id).concat(nextEntry);
        next.revision = Number(current.revision || 0) + 1;
        next.generatedAt = now;
        publishContentSnapshot(next, { targetPath: c.contentPath, expectedRevision: current.revision });
        return buildRecord(target, nextEntry);
      });
      return send({ item: updated });
    }
    if (!['submit', 'approve', 'publish', 'withdraw'].includes(action)) {
      throw invalid('不支持的审核操作', 404);
    }
    const body = await c.readBody(req);
    const expectedRevision = Number(body?.expectedRevision);
    if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0) {
      throw invalid('缺少有效的版本号 expectedRevision');
    }

    const updated = await withContentJobLock(c.contentPath, async () => {
      const current = readRawContentFile(c.contentPath);
      const news = (current.news || []).find((n) => n.id === id);
      if (!news) throw invalid('稿件不存在', 404);
      const existingList = Array.isArray(current.newsLocalizations) ? current.newsLocalizations : [];
      const existing = existingList.find((entry) => entry.id === id) || null;
      const base = buildRecord(news, existing);
      const currentRevision = Number(base.revision || 0);
      if (currentRevision !== expectedRevision) {
        throw invalid('稿件版本已更新，请刷新后重试', 409);
      }

      const now = new Date().toISOString();
      const { source: _ignoredSource, ...persistedBase } = base;
      const nextEntry = { ...persistedBase, revision: currentRevision + 1, updatedAt: now, updatedBy: operator.id };
      const next = structuredClone(current);
      const targetNews = next.news.find((n) => n.id === id);

      if (action === 'submit') {
        if (!['draft', 'rejected', 'failed'].includes(base.status)) {
          throw invalid('仅草稿或待修改稿件可提交审核', 409);
        }
        nextEntry.status = 'review';
      } else if (action === 'approve') {
        if (base.status !== 'review') {
          throw invalid('仅待审核稿件可执行审核通过', 409);
        }
        nextEntry.status = 'approved';
        nextEntry.approvedAt = now;
        nextEntry.approvedBy = operator.id;
      } else if (action === 'publish') {
        if (base.status !== 'approved') {
          throw invalid('仅审核通过的稿件可发布到首页', 409);
        }
        nextEntry.status = 'approved';
        nextEntry.publishedAt = now;
        nextEntry.publishedBy = operator.id;
        nextEntry.withdrawnAt = null;
        if (targetNews) targetNews.published = true;
      } else if (action === 'withdraw') {
        if (!base.publishedAt && base.status !== 'approved' && news.published === false) {
          throw invalid('该稿件当前未发布', 409);
        }
        nextEntry.status = 'withdrawn';
        nextEntry.publishedAt = null;
        nextEntry.withdrawnAt = now;
        nextEntry.withdrawnBy = operator.id;
        if (targetNews) targetNews.published = false;
      }

      next.newsLocalizations = existingList.filter((entry) => entry.id !== id).concat(nextEntry);
      next.revision = Number(current.revision || 0) + 1;
      next.generatedAt = now;
      publishContentSnapshot(next, { targetPath: c.contentPath, expectedRevision: current.revision });
      return buildRecord(targetNews || news, nextEntry);
    });

    return send({ item: updated });
  }

  return false;
}

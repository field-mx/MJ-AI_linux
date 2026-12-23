import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { extractArticleFromHtml, isTemplateSummary, cleanRssSummary } from '../../server/content/article-extract.mjs';
import { generateNewsBriefWithDeepSeek } from '../../server/content/news-deepseek.mjs';
import { presentNews } from '../../server/content/news-media.mjs';
import { emptyContent } from '../../server/storage/content-store.mjs';

const execFileAsync = promisify(execFile);

test('extractArticleFromHtml extracts lead, headings, highlights, and caps rawSnippet <= 800 chars', () => {
  const html = `
    <html><body>
      <nav><p>导航栏菜单内容不应该被提取到正文中，这是一段足够长的导航文本。</p></nav>
      <article>
        <h2>模型能力升级</h2>
        <p>第一段正文：DeepSeek 发布了新版推理模型，在数学和代码评测上提升 35%，支持 128K 上下文窗口。</p>
        <h2>开放生态与部署</h2>
        <p>第二段正文：开发者可以通过标准 API 接入该模型，并且官方提供了完整的开源权重和本地部署说明文档。</p>
        <p>关注我们公众号获取更多最新资讯和免费资料下载。</p>
      </article>
      <footer><p>版权所有 2026 示例媒体未经授权禁止转载。</p></footer>
    </body></html>
  `;
  const result = extractArticleFromHtml(html);
  assert.ok(result.lead.includes('DeepSeek 发布了新版推理模型'));
  assert.deepEqual(result.headings, ['模型能力升级', '开放生态与部署']);
  assert.ok(result.highlights.length >= 1);
  assert.ok(result.rawSnippet.length <= 800);
  assert.ok(!result.rawSnippet.includes('关注我们') && !result.rawSnippet.includes('版权所有') && !result.rawSnippet.includes('导航栏'));
  assert.equal(result.version, 2);
});

test('extractArticleFromHtml handles nested divs without truncating and fetchAndExtractArticle follows https redirects', async () => {
  const nestedHtml = `<html><body><div class="article-content"><div class="author-bar">作者：测试</div><p>第一段完整正文内容，不会被作者栏 div 截断。</p><div class="img-wrap"><img src="https://example.org/p.png" alt="配图"></div><p>第二段完整正文内容，紧随配图包装 div 之后正常保留。</p></div></body></html>`;
  const res = extractArticleFromHtml(nestedHtml);
  const paras = res.blocks.filter(b => b.type === 'p').map(b => b.text);
  assert.equal(paras.length, 2);
  assert.match(paras[1], /第二段完整正文内容/);

  const { fetchAndExtractArticle } = await import('../../server/content/article-extract.mjs');
  let hops = 0;
  const redirected = await fetchAndExtractArticle('https://example.org/old', {
    fetchImpl: async target => {
      hops++;
      if (hops === 1) return new Response('', { status: 301, headers: { location: 'https://example.org/new' } });
      assert.equal(target, 'https://example.org/new');
      return new Response('<article><p>重定向后的完整正文第一段。</p><p>重定向后的完整正文第二段。</p></article>', { status: 200 });
    }
  });
  assert.equal(hops, 2);
  assert.equal(redirected.blocks.filter(b => b.type === 'p').length, 2);
});

test('isTemplateSummary and cleanRssSummary identify canned summaries and strip boilerplate', () => {
  assert.equal(isTemplateSummary('这篇报道围绕“X”介绍相关进展。'), true);
  assert.equal(isTemplateSummary('Hugging Face 官方技术资讯。'), true);
  assert.equal(isTemplateSummary(''), true);
  assert.equal(isTemplateSummary('DeepSeek 今日开源了全新推理模型，在多个编程基准上取得显著提升。'), false);
  assert.equal(cleanRssSummary('<p>一段正文内容。</p>查看全文点击这里'), '一段正文内容。');
});

test('presentNews exposes extracted (without rawSnippet) and aiBrief, and falls back to Option B/A cleanly', () => {
  const base = {
    id: 'feed_test_1',
    sourceId: 'qbitai',
    canonicalUrl: 'https://example.org/news/1',
    displayTitle: 'Original English Title',
    originalTitle: 'Original English Title',
    summary: 'Short summary',
    publishedAt: '2026-10-01T00:00:00.000Z',
    fetchedAt: '2026-10-01T01:00:00.000Z',
    published: true,
    originalLanguage: 'en',
    extracted: {
      lead: 'Lead paragraph from source.',
      headings: ['Section 1'],
      highlights: ['Highlight 1 from source.'],
      rawSnippet: 'SECRET_RAW_SNIPPET_MUST_NOT_LEAK_TO_PUBLIC_API',
      charCount: 47,
      extractedAt: '2026-10-01T01:05:00.000Z',
      version: 1
    }
  };

  // Option B (extracted only, no aiBrief)
  const optionB = presentNews(base, {});
  assert.equal(optionB.extracted.rawSnippet, undefined);
  assert.equal(optionB.extracted.lead, 'Lead paragraph from source.');
  assert.deepEqual(optionB.extracted.headings, ['Section 1']);
  assert.equal(optionB.aiBrief, undefined);

  // Option C (with aiBrief)
  const optionC = presentNews({
    ...base,
    aiBrief: {
      tldr: '一句话中文速览：介绍模型发布背景与核心指标。',
      corePoints: ['要点一', '要点二'],
      whyItMatters: '适合长文档处理，使用前需核对费用。',
      keyEntities: ['DeepSeek'],
      model: 'deepseek-chat',
      generatedAt: '2026-10-01T02:00:00.000Z',
      version: 1
    }
  }, {});
  assert.equal(optionC.locale, 'zh-CN');
  assert.equal(optionC.summary, '一句话中文速览：介绍模型发布背景与核心指标。');
  assert.equal(optionC.extracted.rawSnippet, undefined);
  assert.deepEqual(optionC.aiBrief.corePoints, ['要点一', '要点二']);
});

test('generateNewsBriefWithDeepSeek guards short rawSnippet (<80 chars), handles errors safely, and parses valid JSON', async () => {
  assert.equal(await generateNewsBriefWithDeepSeek({ title: 'T', rawSnippet: 'too short' }, { apiKey: 'k' }), null);
  assert.equal(await generateNewsBriefWithDeepSeek({ title: 'T', rawSnippet: 'x'.repeat(100) }, { apiKey: '' }), null);
  assert.equal(
    await generateNewsBriefWithDeepSeek(
      { title: 'T', rawSnippet: 'x'.repeat(100) },
      { apiKey: 'k', fetchImpl: async () => { throw new Error('network down'); } }
    ),
    null
  );

  let calledUrl = '';
  const result = await generateNewsBriefWithDeepSeek(
    { title: 'Test Title', rawSnippet: 'A'.repeat(120), headings: ['H1'], originalLanguage: 'en', sourceName: 'TestSource' },
    {
      apiKey: 'test-key-only',
      baseUrl: 'https://custom.deepseek.test/v1/',
      fetchImpl: async (url) => {
        calledUrl = url;
        return {
          ok: true,
          json: async () => ({
            choices: [{
              message: {
                content: JSON.stringify({
                  tldr: '测试速览内容，客观概括核心进展。',
                  corePoints: ['要点一：支持长上下文', '要点二：开源权重'],
                  whyItMatters: '帮助开发者降低本地部署成本。',
                  keyEntities: ['DeepSeek', 'Qwen']
                })
              }
            }]
          })
        };
      }
    }
  );
  assert.equal(calledUrl, 'https://custom.deepseek.test/v1/chat/completions');
  assert.equal(result.tldr, '测试速览内容，客观概括核心进展。');
  assert.deepEqual(result.corePoints, ['要点一：支持长上下文', '要点二：开源权重']);
});

test('backfill-news-content.mjs supports --dry-run and reads config/content-sources.json cleanly', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mijie-backfill-'));
  const contentPath = join(dir, 'content-store.json');
  try {
    writeFileSync(contentPath, JSON.stringify({
      ...emptyContent(),
      revision: 1,
      generatedAt: '2026-10-01T00:00:00.000Z',
      news: [{
        id: 'feed_1',
        sourceId: 'hf-blog',
        canonicalUrl: 'https://huggingface.co/blog/test-post',
        displayTitle: '测试新闻',
        summary: '这篇报道围绕测试。',
        publishedAt: '2026-10-01T00:00:00.000Z',
        fetchedAt: '2026-10-01T00:00:00.000Z',
        published: true,
        originalLanguage: 'zh'
      }]
    }));
    const { stdout } = await execFileAsync(process.execPath, [
      'scripts/backfill-news-content.mjs',
      '--content', contentPath,
      '--limit', '5',
      '--use-deepseek',
      '--dry-run'
    ]);
    const out = JSON.parse(stdout.trim());
    assert.equal(out.dryRun, true);
    assert.equal(out.processed, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

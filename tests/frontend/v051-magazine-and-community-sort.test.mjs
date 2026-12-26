import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { extractArticleFromHtml } from '../../server/content/article-extract.mjs';
import { renderArticleReader, mountArticleReader } from '../../src/modules/article-reader.js';
import { publicCommunityPosts } from '../../server/domain/community.mjs';
import { COMMUNITY_EDITORIAL_ID, COMMUNITY_BOT_ID } from '../../server/domain/community-editorial-identity.mjs';

test('v0.51 extractor detects implicit subheadings, bold segments, data-src images, and concise highlights', () => {
  const html = `
    <article>
      <p><strong>01 核心架构升级</strong></p>
      <p>DeepSeek 发布了新版推理模型，在数学和代码评测上提升 <strong>35%</strong>，支持 <b>128K</b> 上下文窗口。</p>
      <p><strong>这是一句带有句号的普通加粗句子，不应该被识别为小标题。</strong></p>
      <p>一、开源生态与部署方式</p>
      <div class="img-box">
        <img src="data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==" data-src="https://cdn.example.org/arch.png" alt="架构图" />
        <img data-src="https://cdn.example.org/qrcode.png" alt="公众号二维码" />
      </div>
      <p>开发者可以通过标准 API 接入该模型，推理延迟降低 40%，单卡即可运行 7B 量化版本。</p>
      <p>点击关注我们公众号获取更多免费资料。</p>
    </article>
  `;
  const ext = extractArticleFromHtml(html);
  assert.equal(ext.version, 3);
  assert.equal(ext.blocks[0].type, 'h2');
  assert.equal(ext.blocks[0].text, '01 核心架构升级');
  assert.equal(ext.blocks[1].type, 'p');
  assert.ok(Array.isArray(ext.blocks[1].segments));
  assert.ok(ext.blocks[1].segments.some(s => s.bold && s.text === '35%'));
  assert.ok(ext.blocks[1].segments.some(s => s.bold && s.text === '128K'));
  assert.equal(ext.blocks[2].type, 'p');
  assert.equal(ext.blocks[3].type, 'h2');
  assert.equal(ext.blocks[3].text, '一、开源生态与部署方式');
  const imgs = ext.blocks.filter(b => b.type === 'img');
  assert.equal(imgs.length, 1);
  assert.equal(imgs[0].src, 'https://cdn.example.org/arch.png');
  assert.ok(ext.highlights.length >= 2 && ext.highlights.length <= 3);
  assert.ok(ext.highlights.every(s => s.length <= 95 && !/点击关注/.test(s)));
});

test('v0.51 reader renders reading time, escaped keypoints card, magazine styles, and hides broken images without inline onerror', () => {
  const html = renderArticleReader({
    id: 'n-v51',
    displayTitle: '杂志级长文排版测试',
    sourceName: '机器之心',
    publishedAt: '2026-12-20T08:00:00Z',
    canonicalUrl: 'https://example.org/a/1',
    charCount: 1350,
    highlights: ['模型推理速度提升 35%，支持 128K 上下文。', '忽略<script>alert(1)</script>纯文本安全转义。'],
    cover: { src: 'https://example.org/cover.jpg', width: 1200, height: 675 }
  }, {
    identity: { creator: null, following: false },
    content: '<figure class="article-inline-figure"><img src="https://example.org/broken.png" alt="bad" referrerpolicy="no-referrer"></figure><p class="rd-prose">正文内容<strong>重点</strong></p>',
    media: '<img src="https://example.org/cover.jpg" alt="">',
    interactions: { likeCount: 1, bookmarkCount: 0, commentCount: 0, comments: [] },
    user: null,
    closed: true
  });

  assert.match(html, /约 3 分钟/);
  assert.match(html, /<h2 class="article-keypoints-title">要点<\/h2>/);
  assert.doesNotMatch(html, /<script>alert\(1\)<\/script>/);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.doesNotMatch(html, /AI 简报|下一步|启发|onerror=/i);

  const figure = { hidden: false };
  const inlineImg = {
    tagName: 'IMG',
    hidden: false,
    closest(sel) { return sel.includes('article-inline-figure') ? figure : null; }
  };
  const errorHandlers = [];
  const reader = {
    ownerDocument: { defaultView: { location: { href: 'https://example.org' }, navigator: {} }, title: '' },
    addEventListener(type, fn, opts) { if (type === 'error' && opts?.capture) errorHandlers.push(fn); },
    querySelector() { return null; },
    querySelectorAll() { return []; }
  };
  const fakeRoot = { querySelector(sel) { return sel === '[data-article-reader]' ? reader : null; } };
  const ac = new AbortController();
  mountArticleReader(fakeRoot, { route: { id: 'n-v51' }, toast: () => {} }, { id: 'n-v51' }, ac.signal);
  assert.ok(errorHandlers.length >= 1);
  for (const fn of errorHandlers) fn({ target: inlineImg });
  assert.equal(inlineImg.hidden, true);
  assert.equal(figure.hidden, true);
  ac.abort();

  const css = readFileSync(new URL('../../src/styles/discussion.css', import.meta.url), 'utf8');
  assert.match(css, /max-width:\s*680px/);
  assert.match(css, /\.article-keypoints/);
});

test('v0.51 publicCommunityPosts sorts real user posts before editorial and automation posts in both latest and hot', () => {
  const store = {
    users: [
      { id: COMMUNITY_EDITORIAL_ID, name: '[觅解编辑部]', role: 'member', communityPlatformRole: 'editorial' },
      { id: COMMUNITY_BOT_ID, name: 'AI 助手', role: 'member', communityPlatformRole: 'bot' },
      { id: 'u1', name: '张三', role: 'member' },
      { id: 'u2', name: '李四', role: 'member' }
    ],
    communityLikes: [
      { postId: 'ed-1', userId: 'u1' }, { postId: 'ed-1', userId: 'u2' },
      { postId: 'bot-1', userId: 'u1' }
    ],
    communityBookmarks: [],
    communityComments: [],
    communityPosts: [
      {
        id: 'ed-1', authorId: COMMUNITY_EDITORIAL_ID, title: '编辑部热帖', subtitle: '', body: '官方精选内容',
        tags: [], topic: 'practice', publishedAt: '2026-12-23T10:00:00Z', updatedAt: '2026-12-23T10:00:00Z',
        version: 1, status: 'published', visibility: 'public'
      },
      {
        id: 'bot-1', authorId: COMMUNITY_BOT_ID, title: '自动帖', subtitle: '', body: '自动生成内容',
        tags: [], topic: 'practice', publishedAt: '2026-12-23T11:00:00Z', updatedAt: '2026-12-23T11:00:00Z',
        version: 1, status: 'published', visibility: 'public'
      },
      {
        id: 'real-old', authorId: 'u1', title: '真实用户旧帖', subtitle: '', body: '真实讨论一',
        tags: [], topic: 'practice', publishedAt: '2026-12-20T10:00:00Z', updatedAt: '2026-12-20T10:00:00Z',
        version: 1, status: 'published', visibility: 'public'
      },
      {
        id: 'real-new', authorId: 'u2', title: '真实用户新帖', subtitle: '', body: '真实讨论二',
        tags: [], topic: 'practice', publishedAt: '2026-12-21T10:00:00Z', updatedAt: '2026-12-21T10:00:00Z',
        version: 1, status: 'published', visibility: 'public'
      }
    ]
  };

  const latest = publicCommunityPosts(store, { sort: 'latest', limit: 10 }).items.map(p => p.id);
  assert.deepEqual(latest.slice(0, 2), ['real-new', 'real-old']);
  assert.equal(latest.length, 4);

  const hot = publicCommunityPosts(store, { sort: 'hot', limit: 10 }).items.map(p => p.id);
  assert.deepEqual(hot.slice(0, 2), ['real-new', 'real-old']);
  assert.equal(hot.length, 4);
});

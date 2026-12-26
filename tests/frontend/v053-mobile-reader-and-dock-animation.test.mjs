import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readerIcon, mobileReaderQuick } from '../../src/modules/mobile-reader-shell.js';
import { renderArticleReader } from '../../src/modules/article-reader.js';
import { renderCommunityPost } from '../../src/pages/community.js';

const CURVED_SHARE_PATH = 'M14 5l7 6.5-7 6.5v-4C8.5 14 5.2 15.8 3 19c.8-5.5 4.2-9.5 11-10V5Z';

test('v0.53 unifies curved share icon, quick comment bar, and pencil-only mobile footer pill', () => {
  assert.ok(readerIcon('share').includes(CURVED_SHARE_PATH));
  assert.match(mobileReaderQuick({ name: '张三' }), /有话要说，快来评论/);

  const articleHtml = renderArticleReader({
    id: 'n-v53',
    displayTitle: '移动端阅读器测试',
    sourceName: '机器之心',
    publishedAt: '2026-12-24T00:00:00Z',
    canonicalUrl: 'https://example.org/a/1'
  }, {
    identity: { creator: null, following: false },
    content: '<p class="rd-prose">正文</p>',
    media: '',
    interactions: { likeCount: 2, bookmarkCount: 1, commentCount: 0, comments: [] },
    user: { id: 'u1', name: '张三' }
  });
  assert.ok(articleHtml.includes('class="mobile-reader-header"'));
  assert.ok(articleHtml.includes(CURVED_SHARE_PATH));
  assert.match(articleHtml, /class="xhs-comment-quick"[^>]*>.*有话要说，快来评论/);
  assert.match(articleHtml, /aria-label="写评论"/);
  assert.match(articleHtml, /class="xhs-pencil-icon"/);

  const postHtml = renderCommunityPost({
    id: 'p-v53',
    title: '帖子测试',
    body: '内容',
    topic: 'practice',
    topicName: '经验分享',
    tags: [],
    images: [],
    likeCount: 1,
    bookmarkCount: 0,
    commentCount: 0,
    publishedAt: '2026-12-24T00:00:00Z',
    updatedAt: '2026-12-24T00:00:00Z',
    author: { id: 'u1', name: '张三' }
  }, [], { c: { user: { id: 'u1', name: '张三' }, mobileReaderEnabled: true } });
  assert.ok(postHtml.includes(CURVED_SHARE_PATH));
  assert.match(postHtml, /有话要说，快来评论/);
  assert.match(postHtml, /aria-label="写评论"/);
  assert.match(postHtml, /class="xhs-pencil-icon"/);
});

test('v0.53 CSS hides global dock on mobile reading, fixes sticky header, and animates bottom dock without display:none', () => {
  const readerCss = readFileSync(new URL('../../src/styles/mobile-reader.css', import.meta.url), 'utf8');
  assert.match(readerCss, /body\[data-mobile-reading\] \.global-dock-frame[\s\S]*display:\s*none/);
  assert.match(readerCss, /top:\s*0;\s*z-index:\s*40;\s*height:\s*52px/);
  assert.match(readerCss, /\.xhs-composer-pill \.xhs-composer-pill-label\)\s*\{\s*display:\s*none/);

  const dockCss = readFileSync(new URL('../../src/styles/global-dock.css', import.meta.url), 'utf8');
  assert.match(dockCss, /overflow:\s*clip;/);
  assert.match(dockCss, /width:\s*min\(calc\(100vw - 16px\),\s*600px\)/);
  assert.match(dockCss, /transition:\s*clip-path 460ms cubic-bezier\(0\.34, 1\.18, 0\.64, 1\), transform 460ms cubic-bezier\(0\.34, 1\.18, 0\.64, 1\);/);
  assert.doesNotMatch(dockCss, /(?:transition|will-change):[^;]*\b(?:width|height|left|border-radius|padding)\b/);
  assert.doesNotMatch(dockCss, /body\[data-dock-immersive="1"\] \.global-dock-frame > #global-nav a\.nav-item[^}]*display:\s*none/);

  const redesignJs = readFileSync(new URL('../../src/modules/redesign.js', import.meta.url), 'utf8');
  assert.match(redesignJs, /isMobileReader\|\|content\.querySelector\(':scope > \.mobile-reader, :scope > \[data-mobile-reader\]'\)/);
});

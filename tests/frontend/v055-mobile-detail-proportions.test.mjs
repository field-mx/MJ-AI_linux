import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readerIcon } from '../../src/modules/mobile-reader-shell.js';
import { renderCommunityPost } from '../../src/pages/community.js';

test('v0.55 uses lightweight back chevron and two-dot speech bubble comment icon', () => {
  assert.ok(readerIcon('back').includes('M15 18l-6-6 6-6'));
  assert.ok(readerIcon('comment').includes('M21 11.5a8.5 8.5 0 0 1-8.5 8.5H5.5l1.6-3.2A8.5 8.5 0 1 1 21 11.5Z'));
  assert.ok(readerIcon('comment').includes('<circle cx="9.5" cy="11.5" r="1"'));
  assert.ok(readerIcon('comment').includes('<circle cx="14.5" cy="11.5" r="1"'));

  const postHtml = renderCommunityPost({
    id: 'p-v55',
    title: '视觉校准',
    body: '正文',
    topic: 'practice',
    topicName: '经验分享',
    tags: [],
    images: [],
    likeCount: 3,
    bookmarkCount: 1,
    commentCount: 2,
    publishedAt: '2026-12-24T00:00:00Z',
    updatedAt: '2026-12-24T00:00:00Z',
    author: { id: 'u1', name: '张三' }
  }, [], { c: { user: { id: 'u1', name: '张三' }, mobileReaderEnabled: true } });
  assert.match(postHtml, /<circle cx="9\.5" cy="11\.5" r="1"/);
});

test('v0.55 mobile-reader.css hides menu, sets square full-width border-radius 0 media, comment top alignment, and 40%/25px footer proportions', () => {
  const css = readFileSync(new URL('../../src/styles/mobile-reader.css', import.meta.url), 'utf8');
  assert.match(css, /\.community-reader-menu\s*\{\s*display:\s*none;\s*\}/);
  assert.match(css, /border-radius:\s*0\s*!important;\s*width:\s*100%;\s*margin:\s*0;/);
  assert.match(css, /aspect-ratio:\s*1\s*\/\s*1;[\s\S]*object-fit:\s*cover;/);
  assert.match(css, /font-size:\s*19px;\s*font-weight:\s*650;/);
  assert.match(css, /font-size:\s*16\.5px;\s*line-height:\s*1\.68;/);
  assert.match(css, /\.community-reply-author[\s\S]*align-items:\s*flex-start;/);
  assert.match(css, /flex:\s*0 0 40%;\s*max-width:\s*170px;\s*height:\s*40px;/);
  assert.match(css, /width:\s*25px;\s*height:\s*25px;\s*stroke-width:\s*1\.85;/);
});

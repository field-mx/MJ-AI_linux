import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');

test('v0.60: CSS suppresses programmatic focus black box and defines 3-column comment layout', () => {
  const communityCss = read('src/styles/discussion.css');
  const mobileCss = read('src/styles/mobile-reader.css');

  assert.match(communityCss, /\.article-reader-comments \[tabindex="-1"\]:focus/);
  assert.match(communityCss, /\.community-discussion \[tabindex="-1"\]:focus/);
  assert.match(communityCss, /\.mobile-comment-row:focus/);
  assert.match(communityCss, /\.community-reply:focus/);
  assert.match(communityCss, /outline:\s*none\s*!important;\s*box-shadow:\s*none\s*!important;/);
  assert.doesNotMatch(communityCss, /\.community-reply:focus\s*\{\s*outline:\s*2px/);

  assert.match(communityCss, /@keyframes mj-comment-flash/);
  assert.match(communityCss, /\.is-just-posted\s*\{/);

  assert.match(communityCss, /\.mobile-comment-row\s*\{[\s\S]*padding:\s*12px 44px 10px 44px;/);
  assert.match(communityCss, /\.mobile-comment-row \.comment-meta-row\s*\{/);
  assert.match(communityCss, /\.mobile-comment-row \.mobile-comment-like\s*\{[\s\S]*position:\s*absolute;/);
  assert.match(mobileCss, /\.mobile-comment-row \.comment-meta-row\s*\{/);
  assert.match(mobileCss, /\.mobile-comment-row \.portal-actions :is\(button, a\)\s*\{[\s\S]*min-height:\s*24px;/);
});

test('v0.60: article-reader uses 0ms optimistic comment insertion and compact meta-row', () => {
  const src = read('src/modules/article-reader.js');
  assert.match(src, /<div class="comment-meta-row">/);
  assert.match(src, /optNode\.classList\.add\('is-just-posted'\)/);
  assert.match(src, /deltaCount\(1\)/);
  assert.match(src, /deltaCount\(-1\)/);
  assert.match(src, /if\(optNode\.isConnected\)optNode\.dataset\.articleComment=item\.id;/);
  assert.doesNotMatch(src, /revealReaderComments\(posted\|\|heading\)/);
});

test('v0.60: community-discussion exports replyRow and posts new replies optimistically at 0ms', async () => {
  const pageSrc = read('src/pages/community-discussion.js');
  const modSrc = read('src/modules/community-discussion.js');

  assert.match(pageSrc, /export function replyRow\(/);
  assert.match(pageSrc, /<div class="comment-meta-row">/);
  assert.match(modSrc, /import \{[^}]*\breplyRow\b[^}]*\} from '\.\.\/pages\/community-discussion\.js'/);
  assert.match(modSrc, /if\(!sent\.baseVersion\)\{/);
  assert.match(modSrc, /optNode\.classList\.add\('is-just-posted'\)/);
  assert.match(modSrc, /deltaCount\(1\)/);
  assert.match(modSrc, /deltaCount\(-1\)/);
  assert.doesNotMatch(modSrc, /node\.focus\(\{preventScroll:true\}\);showComment\(node/);

  const { replyRow } = await import('../../src/pages/community-discussion.js');
  const html = replyRow({
    id: 'rep-1',
    author: { id: 'u1', name: 'Alice', avatarUrl: '' },
    body: '测试评论',
    publishedAt: '2026-12-25T00:00:00Z',
    updatedAt: '2026-12-25T00:00:00Z',
    liked: false,
    likeCount: 3,
    canDelete: true,
    replyTo: null,
  }, { view: 'post', id: 'post-1' }, 'u1', 'u1');

  assert.match(html, /class="community-reply mobile-comment-row"/);
  assert.match(html, /<div class="comment-meta-row">/);
  assert.match(html, /class="text-button community-reply-like mobile-comment-like like-button"/);
});

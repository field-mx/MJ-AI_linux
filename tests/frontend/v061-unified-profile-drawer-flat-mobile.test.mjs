import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');

test('v0.61: unified profile renders 5 tabs for owner, 3 public tabs for visitor, and hides decorate clutter', async () => {
  const { renderCreatorProfileBody } = await import('../../src/pages/creator-profile.js');
  const payload = {
    creator: {
      id: 'u-1',
      name: 'Alice',
      handle: 'alice',
      skills: ['Prompt'],
      domains: ['Agent'],
      stats: { followingCount: 3, followersCount: 12, likesAndFavoritesCount: 5, worksCount: 1 },
    },
    works: [{ id: 'w-1', title: '测试作品', summary: '简介', usesCount: 1, starsCount: 2 }],
    posts: [{ id: 'p-1', title: '测试帖子', excerpt: '正文' }],
    tasks: [{ id: 't-1', title: '公开任务', summary: '任务说明' }],
    viewerState: { following: false },
  };

  const ownHtml = renderCreatorProfileBody(payload, {
    viewerId: 'u-1',
    tab: 'works',
    ownData: { published: [{ id: 'd-1', title: '我发布的任务', buyerId: 'u-1', status: 'matching' }], accepted: [], favorites: [] },
    user: { id: 'u-1', name: 'Alice', isAdmin: false, isDemo: false },
  });
  assert.match(ownHtml, /@alice/);
  assert.match(ownHtml, /编辑资料/);
  assert.match(ownHtml, /creator-settings-menu/);
  assert.match(ownHtml, /creator-tab-works/);
  assert.match(ownHtml, /creator-tab-posts/);
  assert.match(ownHtml, /creator-tab-published/);
  assert.match(ownHtml, /creator-tab-accepted/);
  assert.match(ownHtml, /creator-tab-favorites/);
  assert.doesNotMatch(ownHtml, /去装修|装修主题/);
  assert.doesNotMatch(ownHtml, /站长控制台|作品审核/);

  const adminHtml = renderCreatorProfileBody(payload, {
    viewerId: 'u-1',
    tab: 'works',
    user: { id: 'u-1', name: 'Alice', isAdmin: true, isDemo: false, canAccessAdminConsole: true, emailVerified: true },
  });
  assert.match(adminHtml, /站长控制台/);
  assert.match(adminHtml, /作品审核/);

  const guestHtml = renderCreatorProfileBody(payload, { viewerId: 'u-2', tab: 'works' });
  assert.match(guestHtml, /creator-tab-works/);
  assert.match(guestHtml, /creator-tab-posts/);
  assert.match(guestHtml, /creator-tab-tasks/);
  assert.doesNotMatch(guestHtml, /creator-tab-accepted|creator-tab-favorites/);
});

test('v0.61: mobile drawer module & CSS define X-style 6-item drawer and left-edge swipe', () => {
  const drawerSrc = read('src/modules/mobile-drawer.js');
  const dockSrc = read('src/modules/global-dock.js');
  const dockCss = read('src/styles/global-dock.css');

  assert.match(dockSrc, /mountMobileDrawer/);
  assert.match(drawerSrc, /\?view=profile&tab=works/);
  assert.match(drawerSrc, /\?view=profile&tab=posts/);
  assert.match(drawerSrc, /\?view=profile&tab=published/);
  assert.match(drawerSrc, /\?view=profile&tab=favorites/);
  assert.match(drawerSrc, /\?view=friends/);
  assert.match(drawerSrc, /\?view=profile&section=settings/);
  assert.match(drawerSrc, /t\.clientX > 28/);
  assert.match(drawerSrc, /dx > 48/);
  assert.match(dockCss, /\.mobile-drawer-panel\s*\{[\s\S]*width:\s*min\(82vw,\s*310px\)/);
  assert.match(dockCss, /cubic-bezier\(0\.32,\s*0\.72,\s*0,\s*1\)/);
});

test('v0.61: portal-surfaces.css flattens non-masonry mobile surfaces while preserving masonry cards', () => {
  const css = read('src/styles/portal-surfaces.css');
  assert.match(css, /:not\(\.work-studio\):not\(\.work-studio \*\):not\(\.info-stream-card\):not\(\.community-card\):not\(\.works-hub-card\)/);
  assert.match(css, /border-radius:\s*0\s*!important;/);
  assert.match(css, /box-shadow:\s*none\s*!important;/);
});

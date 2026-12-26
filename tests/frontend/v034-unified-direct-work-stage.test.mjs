import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {renderWorkDetailBody, mountWorkDetail, mountWorkFullscreen, handleWorkDetailAction} from '../../src/pages/work-detail.js';

const readSource = file => readFileSync(new URL('../../src/' + file, import.meta.url), 'utf8');

const workId = 'work_34343434-3434-4343-8343-343434343434';
const mediaUrl = '/api/public/works/media/44444444-4444-4444-8444-444444444444';
const coverUrl = '/api/public/works/media/55555555-5555-4555-8555-555555555555';
const coverUrl2 = '/api/public/works/media/66666666-6666-4666-8666-666666666666';

const author = {
  id: 'creator-v34',
  name: '林深',
  schoolId: 'tsinghua',
  schoolName: '清华大学',
  major: '交叉信息研究院',
  headline: 'AI 科研工具创作者',
  bio: '专注科研可视化与公式排版。',
  stats: {followingCount: 4, followersCount: 88, likesAndFavoritesCount: 240, worksCount: 5}
};

const baseWork = {
  id: workId,
  workCode: 'MJ:2612.00034',
  type: 'app',
  category: 'research',
  subCategory: 'science',
  title: '公式图形实验室',
  summary: '打开即可直接在画布绘制与推导函数图像。',
  description: '支持实时参数调节、LaTeX 导出与实验数据叠加分析。',
  starsCount: 42,
  usesCount: 128,
  currentVersion: 2,
  approvedAt: '2026-12-10T08:00:00Z',
  fingerprint: 'a'.repeat(64),
  hostedEligible: true,canTryOnPlatform:true,starRank:7,
  runtimeStatus: 'static_sandbox',
  sandboxUrl: '/sandbox/works/' + workId + '/index.html',
  demoVideo: {url: mediaUrl, mimeType: 'video/mp4'},
  coverImages: [
    {url: coverUrl, alt: '主界面预览'},
    {url: coverUrl2, alt: '导出效果'}
  ],
  tags: ['数学', '可视化'],
  packageFile: {id: 'pkg-1'},
  repoUrl: 'https://github.com/example/formula-lab'
};

const versions = [
  {version: 1, publishedAt: '2026-12-09T08:00:00Z', fingerprint: 'b'.repeat(64), changeNote: '首发版本'},
  {version: 2, publishedAt: '2026-12-10T08:00:00Z', fingerprint: 'a'.repeat(64), changeNote: '直用画布优化'}
];

test('sandbox work detail renders direct-use iframe without inert or start gate, and preserves sandbox isolation', () => {
  const html = renderWorkDetailBody({work: baseWork, author, versions, otherWorks: []}, {viewerId: 'visitor',mode:'try'});

  // 1. No tryout card wrapper, no "在线试用" heading, no "开始试用" gate button, no inert
  assert.doesNotMatch(html, /<h2>在线试用<\/h2>/);
  assert.doesNotMatch(html, /work-tryout-panel|work-tryout-toolbar|work-start-tryout|开始试用/);
  const iframe = html.match(/<iframe class="work-sandbox-iframe"[^>]*>/)?.[0];
  assert.ok(iframe, 'sandbox iframe should be rendered');
  assert.doesNotMatch(iframe, /\binert\b/);
  assert.match(iframe, /sandbox="allow-scripts allow-forms"/);
  assert.match(iframe, /referrerpolicy="no-referrer"/);
  assert.doesNotMatch(iframe, /allow-same-origin/);

  // 2. Corner floating tools for fullscreen + new window open
  assert.match(html, /class="work-direct-stage is-sandbox" data-work-tryout-stage/);
  assert.match(html, /class="work-stage-corner-tools"[\s\S]*data-action="work-fullscreen"[\s\S]*aria-label="全屏试用"/);
  assert.match(html, /class="work-stage-corner-tools"[\s\S]*href="\/sandbox\/works\/work_34343434-3434-4343-8343-343434343434\/index\.html"[^>]*target="_blank" rel="noopener noreferrer"[^>]*data-action="work-track-link" data-track-event="demo_click"/);

  // The persistent toolbar sits outside the card, with the original title inside its introduction.
  const toolbar = html.split('<aside')[0];
  assert.match(toolbar, /data-work-toolbar>[\s\S]*data-work-back-intro data-route href="\?view=work&amp;id=MJ%3A2612\.00034" aria-label="返回案例介绍"[^>]*><svg[^]*?<\/svg><\/a>/);
  assert.match(toolbar, /data-action="work-toggle-star"[\s\S]*data-work-stars>42/);
  assert.match(toolbar, /data-work-uses aria-live="polite">128/);
  assert.doesNotMatch(toolbar, /<h1>|存证编号|work-copy-code|防抄袭存证|work-detail-badges|Top 10/);
  const intro = html.split('data-work-intro tabindex="-1" hidden>')[1].split('data-work-trial')[0];
  assert.match(intro, /data-theme-block="hero_header">\s*<h1>公式图形实验室<\/h1>/);
  assert.match(intro, /<p class="work-detail-summary">打开即可直接在画布绘制与推导函数图像。<\/p>/);
  assert.match(html, /data-theme-block="app_stage">\s*<div data-work-card>[\s\S]*data-work-trial tabindex="-1">[\s\S]*works-card-model-logos[\s\S]*work-sandbox-iframe[\s\S]*?<\/div>\s*<\/div>\s*<section class="work-comments" data-work-comments aria-label="作品评论"><\/section>\s*<\/section>/);
});

test('trial mode keeps the full introduction in a hidden panel with all Studio hooks', () => {
  const html = renderWorkDetailBody({work: baseWork, author, versions, otherWorks: []},{mode:'try'});

  // Provenance drawer inside left author_ip sidebar, collapsed by default
  const sidebar = html.match(/<aside class="work-detail-sidebar" data-theme-block="author_ip"[\s\S]*?<\/aside>/)?.[0];
  assert.ok(sidebar);
  assert.match(sidebar, /<details class="work-meta-drawer work-provenance-drawer">\s*<summary>作品信息与防抄袭存证 · MJ:2612\.00034<\/summary>/);
  assert.doesNotMatch(sidebar, /<details[^>]*\bopen\b/);
  assert.match(sidebar, /data-action="work-copy-code"/);
  assert.match(sidebar, /防抄袭存证记录/);
  assert.match(sidebar, /Top 10 托管资格/);

  const intro = html.split('data-work-intro tabindex="-1" hidden>')[1].split('data-work-trial')[0];
  for (const [blockId, title] of [
    ['demo_gallery', '作品演示与效果图'],
    ['intro_body', '详细介绍与适用场景'],
    ['source_actions', '源码下载与同类定制招募']
  ]) {
    const match = intro.match(new RegExp(`<details class="work-meta-drawer[^"]*" data-theme-block="${blockId}" open>[\\s\\S]*?<\\/details>`));
    assert.ok(match, `${blockId} should render inside the inactive introduction`);
    assert.match(match[0], /^<details[^>]*\bopen\b/);
    assert.ok(match[0].includes(`<summary>${title}</summary>`));
  }

  assert.match(html, /data-action="work-lightbox"/);
  assert.match(html, /href="\/api\/public\/works\/MJ%3A2612\.00034\/package"/);
  assert.match(html, /data-action="work-to-publish"[^>]*>去任务广场公开招募/);
  assert.doesNotMatch(html, /<script\b|\son\w+\s*=/i);
});

test('non-sandbox works (pure prompt/Skill, external link, queued package) degrade cleanly in the direct-use stage', () => {
  // 1. Pure prompt / Skill with uploaded demo video
  const skillWork = {
    ...baseWork,
    runtimeStatus: 'none',
    sandboxUrl: '',
    type: 'skill',
    installPrompt: 'npx @mijie/skill install formula-helper',
    coverImages: [{url: coverUrl, alt: '技能示例'}]
  };
  const skillHtml = renderWorkDetailBody({work: skillWork, author});
  assert.match(skillHtml, /class="work-direct-stage is-static"/);
  assert.match(skillHtml, /class="work-stage-media"[\s\S]*<video[^>]+controls muted playsinline/);
  assert.match(skillHtml, /data-action="work-copy-prompt"/);
  assert.match(skillHtml, /npx @mijie\/skill install formula-helper/);
  // Video shown as primary media should not be duplicated inside demo_gallery
  const skillDemo = skillHtml.match(/<details[^>]*data-theme-block="demo_gallery"[\s\S]*?<\/details>/)?.[0] || '';
  assert.doesNotMatch(skillDemo, /<video/);
  assert.match(skillDemo, /data-action="work-lightbox"/);

  // 2. External link only (allowDemoEmbed=false)
  const linkWork = {
    ...baseWork,
    runtimeStatus: 'none',
    sandboxUrl: '',
    demoVideo: null,
    demoUrl: 'https://app.example.test/launch',
    allowDemoEmbed: false,
    coverImages: [{url: coverUrl, alt: '封面预览'}]
  };
  const linkHtml = renderWorkDetailBody({work: linkWork, author});
  assert.doesNotMatch(linkHtml, /<iframe\b/);
  assert.match(linkHtml, /class="work-direct-stage is-static"[\s\S]*class="work-stage-cover-btn"[\s\S]*外部在线体验 ↗/);
  assert.match(linkHtml, /href="https:\/\/app\.example\.test\/launch" target="_blank" rel="noopener noreferrer" data-action="work-track-link" data-track-event="demo_click"/);

  // 3. Queued hosting + source zip only
  const queuedWork = {
    ...baseWork,
    runtimeStatus: 'queued_for_sandbox',
    starRank: 14,
    sandboxUrl: '',
    demoVideo: null,
    demoUrl: '',
    installPrompt: '',
    coverImages: []
  };
  const queuedHtml = renderWorkDetailBody({work: queuedWork, author});
  assert.match(queuedHtml, /当前 Star 排名第 14 名 · 暂未获得在线体验名额/);
  assert.match(queuedHtml, /data-work-support[\s\S]*下载源码压缩包 \(\.zip\)/);
});

test('mountWorkDetail auto-tracks demo_click for direct-use sandbox works and skips it for private or static pages', async t => {
  const tracked = [];
  const originalFetch = globalThis.fetch;
  const originalDoc = Object.getOwnPropertyDescriptor(globalThis, 'document');
  t.after(() => {
    globalThis.fetch = originalFetch;
    if (originalDoc) Object.defineProperty(globalThis, 'document', originalDoc);
    else delete globalThis.document;
  });

  globalThis.fetch = async (url, init) => {
    if (String(url).includes('/track')) tracked.push(JSON.parse(init.body).event);
    return new Response(JSON.stringify({stats: {views: 1, demoClicks: 1, promptCopies: 0, downloadClicks: 0}}), {
      status: 200,
      headers: {'content-type': 'application/json'}
    });
  };
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: {fullscreenEnabled: true, fullscreenElement: null, addEventListener() {}}
  });

  function mountMock({hasIframe, privateWork = false}) {
    const style = () => ({setProperty() {}});
    const grid = {children: [], insertBefore() {}};
    const host = {
      ownerDocument: {
        defaultView: {addEventListener() {}},
        createElement: () => ({className: '', textContent: '', setAttribute() {}, addEventListener() {}, append() {}})
      },
      hasAttribute: attr => attr === 'data-studio-private' && privateWork
    };
    const surface = {
      dataset: {},
      style: style(),
      toggleAttribute() {},
      closest: sel => (sel === '.work-studio-host' ? host : null),
      querySelector: sel => (sel === '.work-theme-grid' ? grid : null)
    };
    const root = {
      dataset: {workId, workCode: baseWork.workCode},
      closest: sel => (sel === '.work-theme-surface' ? surface : sel === '[data-studio-private]' ? (privateWork ? host : null) : null),
      querySelector: sel => {
        if (sel === '.work-sandbox-iframe') return hasIframe ? {} : null;
        if (sel === 'h1') return {textContent: baseWork.title};
        return null;
      },
      addEventListener() {}
    };
    const container = {querySelector: sel => (sel === '[data-work-detail]' ? root : null)};
    mountWorkDetail(container, new AbortController().signal);
  }

  mountMock({hasIframe: true, privateWork: false});
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.deepEqual(tracked, ['view', 'demo_click']);

  tracked.length = 0;
  mountMock({hasIframe: false, privateWork: false});
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.deepEqual(tracked, ['view']);

  tracked.length = 0;
  mountMock({hasIframe: true, privateWork: true});
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.deepEqual(tracked, []);

  // Fullscreen action still works directly without work-start-tryout
  let requested = false;
  const stage = {querySelector: () => ({}), requestFullscreen: async () => { requested = true; }};
  mountWorkFullscreen(stage, new AbortController().signal);
  const handled = await handleWorkDetailAction({
    dataset: {action: 'work-fullscreen'},
    closest: sel => (sel === '[data-work-detail]' ? {dataset: {workId}} : sel === '[data-work-tryout-stage]' ? stage : null)
  }, {});
  assert.equal(handled, true);
  assert.equal(requested, true);
});

test('styles and index.html wire v0.35 cache busting, direct-stage canvas sizing, and frameless header rules', () => {
  const indexHtml = readSource('index.html');
  assert.match(indexHtml, /works-hub\.css\?v=0\.64\.0/);
  assert.match(readSource('modules/redesign.js'), /work-theme-frames\.css\?v=0\.64\.0/);

  const worksCss = readSource('styles/work-base.css');
  assert.match(worksCss, /\.work-sandbox-iframe\{[^}]*height:clamp\(520px,68vh,760px\)/);
  assert.match(worksCss, /\.work-sandbox-iframe\{min-height:460px;height:64dvh\}/);
  assert.match(worksCss, /\.work-stage-corner-tools\{/);
  assert.match(worksCss, /\.work-meta-drawer\{/);

  const framesCss = readSource('styles/work-theme-frames.css');
  assert.match(framesCss, /\.work-theme-surface:not\(\[data-wt-custom\]\) \.work-theme-grid > \.work-detail-head/);
  assert.match(framesCss, /grid-template-rows: auto minmax\(0, 1fr\);/);
  assert.match(framesCss, /\[data-work-mode="try"\] \[data-work-card\][^}]*block-size: var\(--work-card-height/);
  assert.match(framesCss, /\[data-theme-height="compact"\] \.work-sandbox-iframe/);
  assert.match(framesCss, /\[data-theme-height="tall"\] \.work-sandbox-iframe/);
});

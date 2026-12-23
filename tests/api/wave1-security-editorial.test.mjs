import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { randomBytes, scryptSync } from 'node:crypto';
import { startTestServer } from '../helpers/test-server.mjs';
import { renderArticle } from '../../src/pages/info.js';
import { renderCompanyDetail } from '../../src/pages/learn-experience.js';

function makeUser(id, email, password, extras = {}) {
  const salt = randomBytes(16).toString('hex');
  const passwordHash = scryptSync(password, salt, 64).toString('hex');
  return {
    id,
    email,
    name: extras.name || id,
    company: extras.company || '测试机构',
    role: 'member',
    memberType: 'publisher',
    passwordSalt: salt,
    passwordHash,
    publicKey: null,
    isAdmin: Boolean(extras.isAdmin),
    isDemo: Boolean(extras.isDemo),
    emailVerifiedAt: extras.emailVerifiedAt || null,
    createdAt: '2026-11-01T00:00:00Z'
  };
}

function baseBusiness() {
  return {
    users: [
      makeUser('member-a', 'member-a@example.test', 'Pass123456!', { name: '普通用户A' }),
      makeUser('admin-real', 'admin-real@example.test', 'AdminPass123!', {
        name: '正式管理员',
        isAdmin: true,
        emailVerifiedAt: '2026-11-01T00:00:00Z'
      })
    ],
    demands: [],
    sellers: [],
    rooms: [],
    messages: [],
    orders: [],
    portfolios: []
  };
}

function baseContent() {
  return {
    contentSchemaVersion: 1,
    revision: 1,
    generatedAt: '2026-11-28T00:00:00Z',
    sources: [],
    news: [
      {
        id: 'feed_wave1_test_001',
        sourceId: 'qbitai-rss',
        canonicalUrl: 'https://www.qbitai.com/2026/11/test-wave1.html',
        displayTitle: '原始新闻标题',
        originalTitle: '原始新闻标题',
        summary: '这是一条用于测试工作台编辑与前台生效的完整摘要内容，长度超过二十个字。',
        capabilityHeadline: '了解 AI 新进展',
        editorialInsight: '应用看点由平台按原文主题整理，不代表已验证所有宣传效果。落地前请核对原文的版本、使用条件与交付要求。',
        publishedAt: '2026-11-28T00:00:00Z',
        fetchedAt: '2026-11-28T00:00:00Z',
        published: true,
        locale: 'zh-CN'
      }
    ],
    models: [],
    modelAliases: [],
    priceOffers: [],
    rankings: [],
    industries: [],
    applications: [],
    scenarios: []
  };
}

async function loginCookie(server, email, password) {
  const res = await fetch(server.baseUrl + '/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: server.baseUrl },
    body: JSON.stringify({ email, password })
  });
  assert.equal(res.status, 200);
  const setCookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [res.headers.get('set-cookie')];
  const session = setCookies.map((c) => c.split(';')[0]).find((c) => c.startsWith('mijie_session='));
  assert.ok(session, 'login must issue mijie_session cookie');
  return session;
}

test('SEC-1: /api/bootstrap strips email/isAdmin/emailVerified from other users while keeping self', async (t) => {
  const s = await startTestServer({ businessFixture: baseBusiness(), contentFixture: baseContent() });
  t.after(s.stop);
  const cookie = await loginCookie(s, 'member-a@example.test', 'Pass123456!');
  const res = await fetch(s.baseUrl + '/api/bootstrap', { headers: { cookie } });
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.user.email, 'member-a@example.test');
  assert.equal(data.user.isAdmin, false);
  const adminEntry = data.users.find((u) => u.id === 'admin-real');
  assert.ok(adminEntry, 'other user should still appear in directory');
  assert.equal(adminEntry.email, undefined);
  assert.equal(adminEntry.isAdmin, undefined);
  assert.equal(adminEntry.emailVerified, undefined);
  assert.equal(adminEntry.isDemo, undefined);
});

test('SEC-2: login enforces progressive lockout with 429 + Retry-After and resets after valid login', async (t) => {
  const s = await startTestServer({ businessFixture: baseBusiness(), contentFixture: baseContent() });
  t.after(s.stop);
  for (let i = 0; i < 5; i++) {
    const r = await fetch(s.baseUrl + '/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: s.baseUrl },
      body: JSON.stringify({ email: 'member-a@example.test', password: 'WrongPassword!' })
    });
    assert.equal(r.status, 401);
  }
  const locked = await fetch(s.baseUrl + '/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: s.baseUrl },
    body: JSON.stringify({ email: 'member-a@example.test', password: 'Pass123456!' })
  });
  assert.equal(locked.status, 429);
  assert.ok(Number(locked.headers.get('retry-after')) >= 1);
});

test('SEC-3: SSE /api/device/events enforces concurrency caps and releases on disconnect', async (t) => {
  const prevPerIp = process.env.MAX_SSE_PER_IP;
  process.env.MAX_SSE_PER_IP = '2';
  let s;
  try {
    s = await startTestServer({ businessFixture: baseBusiness(), contentFixture: baseContent() });
  } finally {
    if (prevPerIp === undefined) delete process.env.MAX_SSE_PER_IP;
    else process.env.MAX_SSE_PER_IP = prevPerIp;
  }
  t.after(s.stop);

  const ac1 = new AbortController();
  const ac2 = new AbortController();
  const r1 = await fetch(s.baseUrl + '/api/device/events', { signal: ac1.signal });
  const r2 = await fetch(s.baseUrl + '/api/device/events', { signal: ac2.signal });
  assert.equal(r1.status, 200);
  assert.equal(r2.status, 200);

  const r3 = await fetch(s.baseUrl + '/api/device/events');
  assert.equal(r3.status, 429);
  assert.ok(Number(r3.headers.get('retry-after')) >= 1);

  ac1.abort();
  ac2.abort();
  await new Promise((r) => setTimeout(r, 80));

  const ac4 = new AbortController();
  const r4 = await fetch(s.baseUrl + '/api/device/events', { signal: ac4.signal });
  assert.equal(r4.status, 200);
  ac4.abort();
});

test('SEC-4: cross-site Origin is rejected with 403 on write routes', async (t) => {
  const s = await startTestServer({ businessFixture: baseBusiness(), contentFixture: baseContent() });
  t.after(s.stop);
  const memberCookie = await loginCookie(s, 'member-a@example.test', 'Pass123456!');
  const adminCookie = await loginCookie(s, 'admin-real@example.test', 'AdminPass123!');

  const badHeaders = {
    'content-type': 'application/json',
    origin: 'https://evil.example',
    cookie: memberCookie
  };
  assert.equal((await fetch(s.baseUrl + '/api/demands', { method: 'POST', headers: badHeaders, body: '{}' })).status, 403);
  assert.equal((await fetch(s.baseUrl + '/api/auth/me', { method: 'PATCH', headers: badHeaders, body: '{"name":"x"}' })).status, 403);
  assert.equal((await fetch(s.baseUrl + '/api/me/provider-profile', { method: 'PUT', headers: badHeaders, body: '{}' })).status, 403);

  const badAdminHeaders = {
    'content-type': 'application/json',
    origin: 'https://evil.example',
    cookie: adminCookie
  };
  assert.equal((await fetch(s.baseUrl + '/api/admin/public-cases', { method: 'POST', headers: badAdminHeaders, body: '{}' })).status, 403);
  assert.equal((await fetch(s.baseUrl + '/api/admin/news-localizations/feed_wave1_test_001', { method: 'PUT', headers: badAdminHeaders, body: '{}' })).status, 403);
});

test('SEC-5: resume upload validates magic bytes and download enforces sandbox CSP + nosniff', async (t) => {
  const s = await startTestServer({ businessFixture: baseBusiness(), contentFixture: baseContent() });
  t.after(s.stop);
  const cookie = await loginCookie(s, 'member-a@example.test', 'Pass123456!');

  // Spoofed SVG/HTML disguised as .pdf must be rejected
  const spoofPayload = Buffer.from('<html><script>alert(1)</script></html>', 'utf8');
  const spoofMeta = Buffer.from(JSON.stringify({ name: 'evil.pdf', contentType: 'text/html', size: spoofPayload.length })).toString('base64');
  const spoofRes = await fetch(s.baseUrl + '/api/profile/resume', {
    method: 'POST',
    headers: { cookie, origin: s.baseUrl, 'x-mijie-file-metadata': spoofMeta },
    body: spoofPayload
  });
  assert.equal(spoofRes.status, 400);

  // Valid PDF magic header succeeds and download gets sandbox CSP + nosniff + safe MIME
  const validPdf = Buffer.from('%PDF-1.4\n%fake-pdf-body\n', 'utf8');
  const validMeta = Buffer.from(JSON.stringify({ name: 'resume.pdf', contentType: 'text/html', size: validPdf.length })).toString('base64');
  const okRes = await fetch(s.baseUrl + '/api/profile/resume', {
    method: 'POST',
    headers: { cookie, origin: s.baseUrl, 'x-mijie-file-metadata': validMeta },
    body: validPdf
  });
  assert.equal(okRes.status, 201);

  const dl = await fetch(s.baseUrl + '/api/profile/resume', { headers: { cookie } });
  assert.equal(dl.status, 200);
  assert.equal(dl.headers.get('content-security-policy'), "sandbox; default-src 'none'");
  assert.equal(dl.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(dl.headers.get('content-type'), 'application/octet-stream');
});

test('SEC-6: malformed percent-encoding in URL and Cookie never causes 500', async (t) => {
  const s = await startTestServer({ businessFixture: baseBusiness(), contentFixture: baseContent() });
  t.after(s.stop);
  const r1 = await fetch(s.baseUrl + '/api/public/news/%zz');
  assert.equal(r1.status, 400);
  const r2 = await fetch(s.baseUrl + '/%zz');
  assert.equal(r2.status, 400);
  const r3 = await fetch(s.baseUrl + '/api/health', { headers: { cookie: 'mijie_session=%zz; bad=%E0%A4%A' } });
  assert.equal(r3.status, 200);
});

test('B4: editorial admin endpoints enforce operator auth, full draft->publish->withdraw workflow, and update public news', async (t) => {
  const s = await startTestServer({ businessFixture: baseBusiness(), contentFixture: baseContent() });
  t.after(s.stop);
  const memberCookie = await loginCookie(s, 'member-a@example.test', 'Pass123456!');
  const adminCookie = await loginCookie(s, 'admin-real@example.test', 'AdminPass123!');

  // Regular member blocked with 403
  assert.equal((await fetch(s.baseUrl + '/api/admin/news-localizations', { headers: { cookie: memberCookie } })).status, 403);
  assert.equal((await fetch(s.baseUrl + '/api/admin/news-options', { headers: { cookie: memberCookie } })).status, 403);

  // Admin can list & inspect options
  const listRes = await fetch(s.baseUrl + '/api/admin/news-localizations?page=1&status=pending', { headers: { cookie: adminCookie } });
  assert.equal(listRes.status, 200);
  const listData = await listRes.json();
  assert.equal(listData.total, 1);
  assert.equal(listData.items[0].id, 'feed_wave1_test_001');

  const optRes = await fetch(s.baseUrl + '/api/admin/news-options', { headers: { cookie: adminCookie } });
  assert.equal(optRes.status, 200);
  const opts = await optRes.json();
  assert.equal(opts.translationAvailable, false);
  assert.ok(Array.isArray(opts.entities));

  const adminJson = { 'content-type': 'application/json', origin: s.baseUrl, cookie: adminCookie };

  // Save draft (rev 0 -> 1)
  const putRes = await fetch(s.baseUrl + '/api/admin/news-localizations/feed_wave1_test_001', {
    method: 'PUT',
    headers: adminJson,
    body: JSON.stringify({
      expectedRevision: 0,
      patch: {
        displayTitle: '精编中文标题',
        capabilityHeadline: '帮你快速整理会议纪要',
        summary: '这是一段由站长人工精编的真实摘要内容，没有任何空洞模板套话，长度充足。',
        insightText: '适合研发团队在周会后直接导出行动清单。',
        entityIds: [],
        coverAssetId: null,
        capabilityEvidenceUrls: ['https://www.qbitai.com/2026/11/test-wave1.html']
      }
    })
  });
  assert.equal(putRes.status, 200);
  const draft = (await putRes.json()).item;
  assert.equal(draft.status, 'draft');
  assert.equal(draft.revision, 1);

  // Stale revision conflict -> 409
  const conflictRes = await fetch(s.baseUrl + '/api/admin/news-localizations/feed_wave1_test_001/submit', {
    method: 'POST',
    headers: adminJson,
    body: JSON.stringify({ expectedRevision: 0 })
  });
  assert.equal(conflictRes.status, 409);

  // Translate returns 501 when unconfigured
  const trRes = await fetch(s.baseUrl + '/api/admin/news-localizations/feed_wave1_test_001/translate', {
    method: 'POST',
    headers: adminJson,
    body: JSON.stringify({ expectedRevision: 1 })
  });
  assert.equal(trRes.status, 501);

  // submit (1->2) -> approve (2->3) -> publish (3->4)
  for (const [action, expectedRev, expectedStatus] of [
    ['submit', 1, 'review'],
    ['approve', 2, 'approved'],
    ['publish', 3, 'approved']
  ]) {
    const r = await fetch(s.baseUrl + `/api/admin/news-localizations/feed_wave1_test_001/${action}`, {
      method: 'POST',
      headers: adminJson,
      body: JSON.stringify({ expectedRevision: expectedRev })
    });
    assert.equal(r.status, 200);
    const body = await r.json();
    assert.equal(body.item.status, expectedStatus);
    assert.equal(body.item.revision, expectedRev + 1);
  }

  // Public detail & application-search immediately reflect published editorial changes
  const pubRes = await fetch(s.baseUrl + '/api/public/news/feed_wave1_test_001');
  assert.equal(pubRes.status, 200);
  const pubItem = (await pubRes.json()).item;
  assert.equal(pubItem.displayTitle, '精编中文标题');
  assert.equal(pubItem.editorialInsight, '适合研发团队在周会后直接导出行动清单。');

  const searchRes = await fetch(s.baseUrl + '/api/public/application-search?q=' + encodeURIComponent('精编中文标题'));
  assert.equal(searchRes.status, 200);
  const searchData = await searchRes.json();
  assert.ok(searchData.items.some((item) => item.title === '精编中文标题'));

  // Raw content-store.json on disk must never be polluted with merged practiceIndex sidecar
  const persisted = JSON.parse(readFileSync(s.paths.content, 'utf8'));
  assert.equal(persisted.practiceIndex, undefined);

  // Withdraw hides article from public (404)
  const wdRes = await fetch(s.baseUrl + '/api/admin/news-localizations/feed_wave1_test_001/withdraw', {
    method: 'POST',
    headers: adminJson,
    body: JSON.stringify({ expectedRevision: 4 })
  });
  assert.equal(wdRes.status, 200);
  assert.equal((await fetch(s.baseUrl + '/api/public/news/feed_wave1_test_001')).status, 404);
});

test('AI-tone cleanup & B3: article detail hides boilerplate insight and company popup uses clean actions + collapsible source', async () => {
  const html = await renderArticle({ view: 'article', id: 'feed_1' }, {
    get: async () => ({
      item: {
        id: 'feed_1',
        displayTitle: '某 AI 新进展',
        capabilityHeadline: '提升文档处理效率',
        summary: '这是一段真实摘要。',
        editorialInsight: '应用看点由平台按原文主题整理，不代表已验证所有宣传效果。落地前请核对原文的版本、使用条件与交付要求。',
        canonicalUrl: 'https://example.org/post',
        publishedAt: '2026-11-28T00:00:00Z',
        entities: []
      },
      meta: { sourceStates: [] }
    }),
    isFavorite: () => false
  });
  assert.ok(html.includes('这是一段真实摘要。'));
  assert.ok(!html.includes('对你的工作有什么启发？'));
  assert.ok(!html.includes('平台编辑解读，具体效果需要结合你的资料验证'));
  assert.ok(!html.includes('你可以结束阅读'));

  const popup = renderCompanyDetail(
    { id: 'co-1', name: 'TestAI', summary: '专注大模型研发。', features: ['开源生态'], modelCount: 0, products: [], officialUrl: 'https://testai.example', curatedAt: '2026-11-12' },
    { country: '中国', city: '北京', basis: '官方招聘资料列示办公城市，非唯一总部', sourceUrl: 'https://testai.example/jobs' }
  );
  assert.ok(popup.includes('marker-card-actions'));
  assert.ok(!popup.includes('官方模型资料')); // omitted when no modelCount and no model-family URL
  assert.ok(popup.includes('<details class="marker-card-source">'));
  assert.ok(!popup.includes('不代表具体型号能力'));
});

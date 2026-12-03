import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { startTestServer } from '../helpers/test-server.mjs';
import { isSmsAuthConfigured, signAcs3Request } from '../../server/auth/aliyun-sms.mjs';
import { createPhoneVerificationStore, maskPhone, normalizeChinaPhone } from '../../server/auth/phone-verification.mjs';
import { hardenDemoAccountsInStore } from '../../scripts/harden-demo-accounts.mjs';

test('1. Aliyun ACS3-HMAC-SHA256 signing and isSmsAuthConfigured', () => {
  assert.equal(isSmsAuthConfigured({}), false);
  assert.equal(
    isSmsAuthConfigured({
      ALIYUN_SMS_ACCESS_KEY_ID: 'id',
      ALIYUN_SMS_ACCESS_KEY_SECRET: 'sec',
      ALIYUN_SMS_SIGN_NAME: 'sign',
      ALIYUN_SMS_TEMPLATE_CODE: 'SMS_1'
    }),
    true
  );

  const signed = signAcs3Request({
    method: 'POST',
    pathname: '/',
    query: { PhoneNumber: '13800138000', SignName: '测试' },
    headers: { 'x-acs-action': 'SendSmsVerifyCode', 'x-acs-version': '2017-05-25' },
    body: '',
    accessKeyId: 'ak_test',
    accessKeySecret: 'sk_test'
  });
  assert.ok(signed.authorization.startsWith('ACS3-HMAC-SHA256 Credential=ak_test,SignedHeaders='));
  assert.ok(signed.signedHeaders.includes('host'));
  assert.ok(signed.signedHeaders.includes('x-acs-action'));
  assert.ok(signed.stringToSign.startsWith('ACS3-HMAC-SHA256\n'));
});

test('2. +86 phone normalization, masking, quotas (60s/5/10/200), expiry, 5-attempt lockout, purpose isolation', () => {
  assert.equal(normalizeChinaPhone('138 0013 8000'), '+8613800138000');
  assert.equal(normalizeChinaPhone('+8613912345678'), '+8613912345678');
  assert.equal(normalizeChinaPhone('+14155552671'), null);
  assert.equal(normalizeChinaPhone('12345'), null);
  assert.equal(maskPhone('+8613800138000'), '+86138****8000');

  const dir = mkdtempSync(join(tmpdir(), 'mijie-phone-'));
  try {
    const store = createPhoneVerificationStore({ filePath: join(dir, 'pv.json') });
    const t0 = Date.UTC(2026, 11, 3, 4, 0, 0);

    // 60s cooldown
    const issued1 = store.checkAndIssue({ phone: '13800138000', ip: '1.1.1.1', purpose: 'register', now: t0 });
    assert.throws(() => store.checkAndIssue({ phone: '13800138000', ip: '1.1.1.1', purpose: 'register', now: t0 + 10_000 }), /频繁/);

    // Cross-purpose isolation
    assert.throws(() => store.verifyAndConsume({ phone: '13800138000', code: issued1.code, purpose: 'login', now: t0 + 1000 }), /过期或不存在/);

    // 5-attempt lockout
    for (let i = 0; i < 4; i++) {
      assert.throws(() => store.verifyAndConsume({ phone: '13800138000', code: '000000', purpose: 'register', now: t0 + 1000 }), /错误/);
    }
    assert.throws(() => store.verifyAndConsume({ phone: '13800138000', code: '000000', purpose: 'register', now: t0 + 1000 }), /作废/);
    assert.throws(() => store.verifyAndConsume({ phone: '13800138000', code: issued1.code, purpose: 'register', now: t0 + 1000 }), /过期或不存在/);

    // 5-min expiry
    const issued2 = store.checkAndIssue({ phone: '13800138001', ip: '1.1.1.2', purpose: 'login', now: t0 });
    assert.throws(() => store.verifyAndConsume({ phone: '13800138001', code: issued2.code, purpose: 'login', now: t0 + 5 * 60 * 1000 + 1 }), /过期/);

    // Same phone max 5/day
    for (let i = 0; i < 5; i++) {
      store.checkAndIssue({ phone: '13800138002', ip: `1.1.2.${i}`, purpose: 'login', now: t0 + i * 65_000 });
    }
    assert.throws(() => store.checkAndIssue({ phone: '13800138002', ip: '1.1.2.9', purpose: 'login', now: t0 + 6 * 65_000 }), /上限/);

    // Same IP max 10/day
    for (let i = 0; i < 10; i++) {
      store.checkAndIssue({ phone: `1390000000${i}`, ip: '2.2.2.2', purpose: 'login', now: t0 });
    }
    assert.throws(() => store.checkAndIssue({ phone: '13900000099', ip: '2.2.2.2', purpose: 'login', now: t0 }), /网络今日/);

    // Global 200/day hard cap
    const dir2 = mkdtempSync(join(tmpdir(), 'mijie-phone-cap-'));
    try {
      const capStore = createPhoneVerificationStore({ filePath: join(dir2, 'pv-cap.json') });
      for (let i = 0; i < 200; i++) {
        const p = `137${String(10000000 + i)}`;
        capStore.checkAndIssue({ phone: p, ip: `10.0.${Math.floor(i / 250)}.${i % 250}`, purpose: 'login', now: t0 });
      }
      assert.throws(() => capStore.checkAndIssue({ phone: '13799999999', ip: '10.1.1.1', purpose: 'login', now: t0 }), /全站短信配额/);
    } finally {
      rmSync(dir2, { recursive: true, force: true });
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('3. /api/auth/capabilities, 503 when unconfigured, CSRF 403, demo hardening & zero demo UI', async (t) => {
  const s = await startTestServer();
  t.after(s.stop);

  const caps = await (await fetch(`${s.baseUrl}/api/auth/capabilities`)).json();
  assert.deepEqual(caps, { smsEnabled: false, emailEnabled: true });

  const smsRes = await fetch(`${s.baseUrl}/api/auth/sms/send-code`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: s.baseUrl, 'sec-fetch-site': 'same-origin' },
    body: JSON.stringify({ phone: '13800138000', purpose: 'register' })
  });
  assert.equal(smsRes.status, 503);

  // Cross-site Origin 403 on new POST auth routes
  for (const route of ['/api/auth/sms/send-code', '/api/auth/register-phone', '/api/auth/login-sms', '/api/auth/reset-password-sms', '/api/auth/bind-phone']) {
    const res = await fetch(`${s.baseUrl}${route}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'https://evil.example' },
      body: JSON.stringify({})
    });
    assert.equal(res.status, 403, `Expected 403 for ${route}`);
  }

  // Demo hardening
  const sampleStore = {
    users: [
      { id: 'buyer-1', email: 'publisher@mijie.demo', isDemo: true, isAdmin: true, passwordSalt: 'aa', passwordHash: 'bb' },
      { id: 'real-admin', email: 'admin@mijie.work', isDemo: false, isAdmin: true, passwordSalt: 'cc', passwordHash: 'dd' }
    ],
    sessions: [{ id: 's1', userId: 'buyer-1' }, { id: 's2', userId: 'real-admin' }],
    demands: [{ id: 'd1' }],
    conversations: [{ id: 'c1' }]
  };
  const summary = hardenDemoAccountsInStore(sampleStore);
  assert.equal(summary.hardenedUsers, 1);
  assert.equal(summary.clearedSessions, 1);
  assert.equal(summary.preservedDemands, 1);
  assert.equal(summary.preservedConversations, 1);
  assert.equal(sampleStore.users[0].isAdmin, false);
  assert.equal(sampleStore.users[1].isAdmin, true);
  assert.equal(sampleStore.sessions.length, 1);

  // Zero demo UI in frontend
  const html = readFileSync(new URL('../../src/index.html', import.meta.url), 'utf8');
  const appJs = readFileSync(new URL('../../src/app.js', import.meta.url), 'utf8');
  assert.ok(!html.includes('data-demo-email') && !html.includes('Demo123456'));
  assert.ok(!appJs.includes('data-demo-email') && !appJs.includes('Demo123456'));
});

test('4. E2E HTTP phone auth flow: register-phone -> login -> login-sms -> 404 unregistered -> reset-password-sms -> bind-phone 409', async (t) => {
  const s = await startTestServer();
  t.after(s.stop);

  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const seedCode = (purpose, phone, code) => {
    const salt = 'testsalt12345678';
    const hash = createHash('sha256').update(`${salt}:${code}`).digest('hex');
    return { [`${purpose}:${phone}`]: { hash, salt, purpose, issuedAt: Date.now(), expiresAt: Date.now() + 300_000, attempts: 0 } };
  };

  const pvPath = join(s.paths.dir, 'phone-verification.json');
  writeFileSync(pvPath, JSON.stringify({
    day,
    globalCount: 3,
    phoneCounts: {},
    ipCounts: {},
    codes: {
      ...seedCode('register', '+8613800138000', '111222'),
      ...seedCode('register', '+8613800138001', '111223'),
      ...seedCode('login', '+8613800138000', '333444'),
      ...seedCode('reset', '+8613800138000', '555666'),
      ...seedCode('bind', '+8613800138000', '777888')
    }
  }));

  const post = (path, body, cookie) => fetch(`${s.baseUrl}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: s.baseUrl, ...(cookie ? { cookie } : {}) },
    body: JSON.stringify(body)
  });

  // 1. Register phone-only user (email: null)
  const regRes = await post('/api/auth/register-phone', { phone: '13800138000', code: '111222', password: 'PhonePass123!', name: '手机用户' });
  assert.equal(regRes.status, 201);
  const regData = await regRes.json();
  assert.equal(regData.user.email, null);
  assert.equal(regData.user.phoneMasked, '+86138****8000');
  const cookie1 = regRes.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');

  // 2. Phone + password login
  const pwdLogin = await post('/api/auth/login', { identifier: '+8613800138000', password: 'PhonePass123!' });
  assert.equal(pwdLogin.status, 200);

  // 3. Phone + SMS login
  const smsLogin = await post('/api/auth/login-sms', { phone: '13800138000', code: '333444' });
  assert.equal(smsLogin.status, 200);

  // 4. Unregistered phone SMS login -> 404
  const unregLogin = await post('/api/auth/login-sms', { phone: '13800138999', code: '000000' });
  assert.equal(unregLogin.status, 404);

  // 5. Reset password via SMS -> revokes old session cookie1
  const resetRes = await post('/api/auth/reset-password-sms', { phone: '13800138000', code: '555666', newPassword: 'NewPhonePass123!' });
  assert.equal(resetRes.status, 200);
  const bootAfterReset = await (await fetch(`${s.baseUrl}/api/bootstrap`, { headers: { cookie: cookie1 } })).json();
  assert.equal(bootAfterReset.currentUser ?? null, null);

  // 6. Another user binding already-used phone -> 409
  const reg2 = await post('/api/auth/register-phone', { phone: '13800138001', code: '111223', password: 'PhonePass123!', name: '手机用户2' });
  assert.equal(reg2.status, 201);
  const cookie2 = reg2.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
  const bindConflict = await post('/api/auth/bind-phone', { phone: '13800138000', code: '777888' }, cookie2);
  assert.equal(bindConflict.status, 409);
});

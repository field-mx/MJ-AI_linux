import { createHash, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const ALLOWED_PURPOSES = new Set(['register', 'login', 'bind', 'reset']);
const CODE_TTL_MS = 5 * 60 * 1000;
const COOLDOWN_MS = 60 * 1000;
const MAX_PHONE_PER_DAY = 5;
const MAX_IP_PER_DAY = 10;
const MAX_GLOBAL_PER_DAY = 200;
const MAX_ATTEMPTS = 5;

export function normalizeChinaPhone(raw = '') {
  const cleaned = String(raw || '').trim().replace(/[\s-]/g, '');
  const stripped = cleaned.startsWith('+86') ? cleaned.slice(3) : cleaned.startsWith('86') && cleaned.length === 13 ? cleaned.slice(2) : cleaned;
  if (!/^1[3-9]\d{9}$/.test(stripped)) return null;
  return `+86${stripped}`;
}

export function maskPhone(phone = '') {
  const norm = normalizeChinaPhone(phone);
  if (!norm) return '';
  const digits = norm.slice(3);
  return `+86${digits.slice(0, 3)}****${digits.slice(7)}`;
}

function beijingDay(nowMs = Date.now()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date(nowMs));
}

function hashCode(code, salt) {
  return createHash('sha256').update(`${salt}:${code}`).digest('hex');
}

export function createPhoneVerificationStore({ filePath }) {
  mkdirSync(dirname(filePath), { recursive: true });

  function readState() {
    if (!existsSync(filePath)) {
      return { day: beijingDay(), globalCount: 0, phoneCounts: {}, ipCounts: {}, codes: {} };
    }
    try {
      const parsed = JSON.parse(readFileSync(filePath, 'utf8'));
      return {
        day: parsed.day || beijingDay(),
        globalCount: Number(parsed.globalCount || 0),
        phoneCounts: parsed.phoneCounts || {},
        ipCounts: parsed.ipCounts || {},
        codes: parsed.codes || {}
      };
    } catch {
      return { day: beijingDay(), globalCount: 0, phoneCounts: {}, ipCounts: {}, codes: {} };
    }
  }

  function writeState(state) {
    const tmp = `${filePath}.${randomUUID()}.tmp`;
    writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf8');
    renameSync(tmp, filePath);
  }

  function rollDay(state, nowMs) {
    const today = beijingDay(nowMs);
    if (state.day !== today) {
      state.day = today;
      state.globalCount = 0;
      state.phoneCounts = {};
      state.ipCounts = {};
    }
    for (const [key, entry] of Object.entries(state.codes)) {
      if (!entry || entry.expiresAt <= nowMs) delete state.codes[key];
    }
  }

  function checkAndIssue({ phone, ip = 'unknown', purpose, now = Date.now() }) {
    if (!ALLOWED_PURPOSES.has(purpose)) {
      throw Object.assign(new Error('验证码用途无效'), { status: 400 });
    }
    const normPhone = normalizeChinaPhone(phone);
    if (!normPhone) {
      throw Object.assign(new Error('仅支持中国大陆 +86 手机号'), { status: 400 });
    }

    const state = readState();
    rollDay(state, now);

    const key = `${purpose}:${normPhone}`;
    const existing = state.codes[key];
    if (existing && now - existing.issuedAt < COOLDOWN_MS) {
      const retryAfter = Math.ceil((COOLDOWN_MS - (now - existing.issuedAt)) / 1000);
      throw Object.assign(new Error(`发送过于频繁，请 ${retryAfter} 秒后再试`), {
        status: 429,
        headers: { 'retry-after': String(retryAfter) }
      });
    }

    if (state.globalCount >= MAX_GLOBAL_PER_DAY) {
      throw Object.assign(new Error('今日全站短信配额已用完，请明日再试或使用邮箱'), { status: 429 });
    }
    if ((state.phoneCounts[normPhone] || 0) >= MAX_PHONE_PER_DAY) {
      throw Object.assign(new Error('该手机号今日验证码次数已达上限'), { status: 429 });
    }
    if ((state.ipCounts[ip] || 0) >= MAX_IP_PER_DAY) {
      throw Object.assign(new Error('当前网络今日验证码次数已达上限'), { status: 429 });
    }

    const code = String(randomInt(100000, 1000000));
    const salt = randomBytes(16).toString('hex');
    state.codes[key] = {
      hash: hashCode(code, salt),
      salt,
      purpose,
      issuedAt: now,
      expiresAt: now + CODE_TTL_MS,
      attempts: 0
    };
    state.globalCount += 1;
    state.phoneCounts[normPhone] = (state.phoneCounts[normPhone] || 0) + 1;
    state.ipCounts[ip] = (state.ipCounts[ip] || 0) + 1;
    writeState(state);

    return { phone: normPhone, code, expiresInSeconds: 300 };
  }

  function verifyAndConsume({ phone, code, purpose, now = Date.now() }) {
    if (!ALLOWED_PURPOSES.has(purpose)) {
      throw Object.assign(new Error('验证码用途无效'), { status: 400 });
    }
    const normPhone = normalizeChinaPhone(phone);
    if (!normPhone) {
      throw Object.assign(new Error('仅支持中国大陆 +86 手机号'), { status: 400 });
    }
    const cleanCode = String(code || '').trim();
    if (!/^\d{6}$/.test(cleanCode)) {
      throw Object.assign(new Error('请输入 6 位数字验证码'), { status: 400 });
    }

    const state = readState();
    rollDay(state, now);
    const key = `${purpose}:${normPhone}`;
    const entry = state.codes[key];

    if (!entry || entry.purpose !== purpose || entry.expiresAt <= now) {
      if (entry) {
        delete state.codes[key];
        writeState(state);
      }
      throw Object.assign(new Error('验证码已过期或不存在，请重新获取'), { status: 400 });
    }

    const expectedBuf = Buffer.from(entry.hash, 'hex');
    const actualBuf = Buffer.from(hashCode(cleanCode, entry.salt), 'hex');
    const match = expectedBuf.length === actualBuf.length && timingSafeEqual(expectedBuf, actualBuf);

    if (!match) {
      entry.attempts = Number(entry.attempts || 0) + 1;
      if (entry.attempts >= MAX_ATTEMPTS) {
        delete state.codes[key];
        writeState(state);
        throw Object.assign(new Error('验证码错误次数过多，已作废，请重新获取'), { status: 400 });
      }
      writeState(state);
      throw Object.assign(new Error('验证码错误'), { status: 400 });
    }

    delete state.codes[key];
    writeState(state);
    return { phone: normPhone };
  }

  return { checkAndIssue, verifyAndConsume };
}

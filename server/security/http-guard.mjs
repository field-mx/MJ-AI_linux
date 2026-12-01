import { openSync, readSync, closeSync } from 'node:fs';

export const SANDBOX_CSP = "sandbox; default-src 'none'";

const SAFE_DOWNLOAD_MIMES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/zip',
  'application/json',
  'application/octet-stream',
  'text/plain',
  'text/csv',
  'image/jpeg',
  'image/png',
  'image/webp'
]);

function httpError(status, message, headers = null) {
  const err = new Error(message);
  err.status = status;
  if (headers) err.headers = headers;
  return err;
}

export function safeDecodeURIComponent(value, fallback = null) {
  try {
    return decodeURIComponent(String(value ?? ''));
  } catch {
    return fallback;
  }
}

export function decodePathParam(value, message = '请求路径编码无效') {
  try {
    return decodeURIComponent(String(value ?? ''));
  } catch {
    throw httpError(400, message);
  }
}

export function requireSameOrigin(req, url, siteOrigin, { requireJson = false, message = '该操作需要来自本站' } = {}) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return;
  if (req.headers['sec-fetch-site'] === 'cross-site') {
    throw httpError(403, message);
  }
  let origin;
  let expected;
  try {
    origin = new URL(req.headers.origin).origin;
    expected = new URL(siteOrigin || url.origin).origin;
  } catch {
    throw httpError(403, message);
  }
  if (origin !== expected) {
    throw httpError(403, message);
  }
  if (requireJson && !/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '')) {
    throw httpError(415, '请使用 JSON 请求');
  }
}

export function safeDownloadContentType(contentType) {
  const normalized = String(contentType || '').split(';')[0].trim().toLowerCase();
  return SAFE_DOWNLOAD_MIMES.has(normalized) ? normalized : 'application/octet-stream';
}

export function validateResumeMagic(filePath, extension) {
  const buf = Buffer.alloc(8);
  const fd = openSync(filePath, 'r');
  let bytesRead = 0;
  try {
    bytesRead = readSync(fd, buf, 0, 8, 0);
  } finally {
    closeSync(fd);
  }
  if (extension === '.pdf') {
    return bytesRead >= 5 && buf[0] === 0x25 && buf[1] === 0x50 && buf[2] === 0x44 && buf[3] === 0x46 && buf[4] === 0x2d;
  }
  if (extension === '.docx') {
    return bytesRead >= 4 && buf[0] === 0x50 && buf[1] === 0x4b && (buf[2] === 0x03 || buf[2] === 0x05 || buf[2] === 0x07) && (buf[3] === 0x04 || buf[3] === 0x06 || buf[3] === 0x08);
  }
  if (extension === '.doc') {
    return bytesRead >= 8 && buf[0] === 0xd0 && buf[1] === 0xcf && buf[2] === 0x11 && buf[3] === 0xe0 && buf[4] === 0xa1 && buf[5] === 0xb1 && buf[6] === 0x1a && buf[7] === 0xe1;
  }
  return false;
}

export function createBoundedWindowLimiter({ windowMs = 15 * 60 * 1000, maxAttempts = 20, maxEntries = 5000 } = {}) {
  const entries = new Map();

  function prune(now = Date.now()) {
    for (const [key, item] of entries) {
      const active = item.timestamps.filter((t) => now - t < windowMs);
      if (!active.length && (!item.lockedUntil || item.lockedUntil <= now)) {
        entries.delete(key);
      } else {
        item.timestamps = active;
      }
    }
  }

  function evictIfFull() {
    while (entries.size >= maxEntries) {
      const oldest = entries.keys().next().value;
      if (oldest === undefined) break;
      entries.delete(oldest);
    }
  }

  function get(key, now = Date.now()) {
    const item = entries.get(key);
    if (!item) return null;
    item.timestamps = item.timestamps.filter((t) => now - t < windowMs);
    if (!item.timestamps.length && (!item.lockedUntil || item.lockedUntil <= now)) {
      entries.delete(key);
      return null;
    }
    return item;
  }

  function check(key, now = Date.now()) {
    const item = get(key, now);
    if (!item) return { allowed: true, retryAfterSeconds: 0 };
    if (item.lockedUntil && item.lockedUntil > now) {
      return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((item.lockedUntil - now) / 1000)) };
    }
    if (item.timestamps.length >= maxAttempts) {
      const oldest = item.timestamps[0];
      return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((oldest + windowMs - now) / 1000)) };
    }
    return { allowed: true, retryAfterSeconds: 0 };
  }

  function hit(key, { lockAfterFailures = 0, backoffScheduleMs = [60_000, 300_000, 900_000] } = {}, now = Date.now()) {
    let item = get(key, now);
    if (!item) {
      evictIfFull();
      item = { timestamps: [], consecutiveFailures: 0, lockedUntil: 0 };
      entries.set(key, item);
    } else {
      entries.delete(key);
      entries.set(key, item);
    }
    item.timestamps.push(now);
    if (lockAfterFailures > 0) {
      item.consecutiveFailures += 1;
      if (item.consecutiveFailures >= lockAfterFailures) {
        const tier = Math.min(backoffScheduleMs.length - 1, Math.floor((item.consecutiveFailures - lockAfterFailures) / lockAfterFailures));
        item.lockedUntil = Math.max(item.lockedUntil || 0, now + backoffScheduleMs[tier]);
      }
    }
    return item;
  }

  function reset(key) {
    entries.delete(key);
  }

  return { check, hit, reset, prune, size: () => entries.size };
}

import {createHash, randomUUID} from 'node:crypto';
import {clientAddress} from '../security/request-context.mjs';
import {invalid} from './task-category.mjs';

const DAY = 86400000;
const businessDay = ms => Math.floor((ms + 8 * 3600000) / DAY);
const useFields = ['demoClicks', 'downloadClicks', 'promptCopies'];
const count = value => Number.isSafeInteger(Number(value)) && Number(value) > 0 ? Number(value) : 0;

function ledger(store) {
  if (store.pointLedger === undefined) return [];
  if (!Array.isArray(store.pointLedger)) throw invalid('积分记录暂时不可用', 503);
  return store.pointLedger;
}

// All writes run synchronously inside the business mutation that accepted the event.
export function appendPointEntry(store, {userId, delta, reason, sourceType, sourceId, dedupeKey}, now = Date.now()) {
  if (![userId, reason, sourceType, sourceId, dedupeKey].every(v => typeof v === 'string' && v.trim()) ||
      !Number.isSafeInteger(delta) || !delta) throw invalid('积分记录无效');
  const rows = ledger(store);
  if (rows.some(row => row.dedupeKey === dedupeKey)) return false;
  if (delta < 0) {
    const balance = rows.reduce((sum, row) => row.userId === userId ? sum + row.delta : sum, 0);
    if (!Number.isSafeInteger(balance) || balance + delta < 0) throw invalid('积分余额不足', 409);
  }
  rows.push({id: randomUUID(), userId, delta, reason, sourceType, sourceId, dedupeKey,
    createdAt: new Date(now).toISOString()});
  store.pointLedger = rows;
  return true;
}

export function getUserPointsSummary(store, userId, {page = 1, pageSize = 20} = {}) {
  page = count(page) || 1;
  pageSize = Math.min(count(pageSize) || 20, 100);
  let totalEarned = 0, totalRedeemed = 0;
  const rows = ledger(store).filter(row => row.userId === userId);
  for (const row of rows) {
    if (row.delta > 0 && row.reason !== 'refund') totalEarned += row.delta;
    else totalRedeemed -= row.delta;
  }
  // Preserve reverse insertion order when multiple entries share a timestamp.
  rows.reverse().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const items = rows.slice((page - 1) * pageSize, page * pageSize)
    .map(({id, delta, reason, sourceType, sourceId, createdAt}) => ({id, delta, reason, sourceType, sourceId, createdAt}));
  return {balance: totalEarned - totalRedeemed, totalEarned, totalRedeemed, items, total: rows.length, page, pageSize};
}

function dailyAward(store, entry, limit, now) {
  const today = businessDay(now);
  let earned = 0;
  for (const row of ledger(store)) {
    if (row.userId === entry.userId && row.reason === entry.reason && row.sourceType === entry.sourceType &&
        (entry.reason === 'post' || row.sourceId === entry.sourceId) && businessDay(Date.parse(row.createdAt)) === today)
      earned += row.delta;
  }
  return earned + entry.delta <= limit && appendPointEntry(store, entry, now);
}

export function awardPublishedPost(store, post, now = Date.now()) {
  if (!post.isPublic) return false;
  return dailyAward(store, {userId: post.authorId, delta: 10, reason: 'post', sourceType: 'post',
    sourceId: post.id, dedupeKey: 'post:' + post.id}, 30, now);
}

export function awardWorkApproval(store, work, now = Date.now()) {
  if (work.authorId === work.reviewedBy || work.status !== 'published') return false;
  return appendPointEntry(store, {userId: work.authorId, delta: 50, reason: 'work_approve',
    sourceType: 'work', sourceId: work.id, dedupeKey: 'work_approve:' + work.id}, now);
}

export function awardLike(store, kind, id, authorId, actorId, now = Date.now()) {
  if (!actorId || actorId === authorId) return false;
  return appendPointEntry(store, {userId: authorId, delta: 3, reason: 'like', sourceType: kind,
    sourceId: id, dedupeKey: ['like', kind, id, actorId].join(':')}, now);
}

export function workUseCount(work, stats) {
  // Pre-ledger works retain their historical usage. New events share one 24h reward window.
  return work.pointUses == null ? useFields.reduce((n, key) => n + count(stats[key]), 0) : count(work.pointUses);
}

export function computeWorkPoints(store, work, stats = work.stats || {}, starsCount = 0) {
  return 50 + Math.floor(count(stats.views) / 10) + 2 * workUseCount(work, stats) + 3 * count(starsCount);
}

export function pointVisitor(req, actor, authorId) {
  if (actor && (actor.id === authorId || actor.isDemo || actor.disabledAt || actor.deletedAt ||
      actor.active === false || ['disabled', 'deleted', 'suspended'].includes(actor.status))) return null;
  const identity = actor?.id ? 'user:' + actor.id : 'ip:' + clientAddress(req);
  return createHash('sha256').update(identity).digest('hex').slice(0, 32);
}

// The preflight prevents duplicate reads from triggering a full store rewrite.
// recordPointVisit repeats the check against fresh state before changing counters.
export function newPointVisit(store, kind, id, visitor, field, now = Date.now()) {
  if (!visitor) return false;
  const stamp = store.pointViewWindows?.[kind + ':' + id]?.seen?.[visitor]?.[field];
  return stamp === undefined || now - stamp >= DAY;
}

function visitWindow(store, key, now) {
  const windows = store.pointViewWindows ??= {};
  if (!windows.nextSweep || windows.nextSweep <= now) {
    for (const window of Object.values(windows)) {
      if (!window?.seen) continue;
      for (const [visitor, stamps] of Object.entries(window.seen)) {
        if (Object.values(stamps).every(time => now - time >= DAY)) delete window.seen[visitor];
      }
    }
    windows.nextSweep = now + 3600000;
  }
  return windows[key] ??= {views: 0, seen: {}};
}

export function recordPointVisit(store, kind, content, visitor, field, now = Date.now()) {
  const {id, authorId} = content;
  if (!newPointVisit(store, kind, id, visitor, field, now)) return false;
  const window = visitWindow(store, kind + ':' + id, now);
  const stamps = window.seen[visitor] ??= {};
  const source = {userId: authorId, sourceType: kind, sourceId: id};
  if (field === 'views') {
    window.views++;
    if (window.views % 10 === 0) {
      dailyAward(store, {...source, delta: 1, reason: 'view_bucket',
        dedupeKey: ['view_bucket', kind, id, window.views / 10].join(':')}, 20, now);
    }
  } else {
    if (kind !== 'work' || !useFields.includes(field)) throw invalid('统计事件类型无效');
    if (stamps.use === undefined || now - stamps.use >= DAY) {
      stamps.use = now;
      content.pointUses = workUseCount(content, content.stats || {}) + 1;
      dailyAward(store, {...source, delta: 2, reason: 'use',
        dedupeKey: ['use', id, visitor, now].join(':')}, 40, now);
    }
  }
  stamps[field] = now;
  if (kind === 'work') {
    const stats = content.stats ??= {};
    stats[field] = count(stats[field]) + 1;
  }
  return true;
}

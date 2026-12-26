import {randomUUID, createHash} from 'node:crypto';
import {requireSameOrigin} from '../security/http-guard.mjs';
import {isOwnerAdmin} from '../domain/admin-runtime-config.mjs';
import {appendPointEntry, getUserPointsSummary} from '../domain/points.mjs';
import {invalid} from '../domain/task-category.mjs';

const privateHeaders = {'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff'};
const defaults = [
  ['compute', 'AI 模型算力体验券', '用于体验 AI 模型推理服务。', 100],
  ['hosting', '案例服务器在线托管体验位', '为通过审核的案例申请在线托管体验。', 200],
  ['souvenir', '觅解 AI 创作者限定周边', '兑换后由站长联系你确认寄送信息。', 500]
];

function initialize(store) {
  // Do not reset empty catalogues or promise unconfirmed stock.
  if (store.pointRewards === undefined) store.pointRewards = defaults.map(([id, name, description, costPoints]) =>
    ({id, name, description, costPoints, stock: 0, enabled: true, revision: 1}));
  if (store.pointRedemptions === undefined) store.pointRedemptions = [];
  if (!Array.isArray(store.pointRewards) || !Array.isArray(store.pointRedemptions))
    throw invalid('积分与奖励暂时不可用', 503);
}

function fields(body, allowed) {
  if (!body || typeof body !== 'object' || Array.isArray(body) || !Object.keys(body).length ||
      Object.keys(body).some(key => !allowed.includes(key))) throw invalid('请求字段无效');
}
function text(value, limit, required = false) {
  if (typeof value !== 'string' || value.length > limit || (required && !value.trim()) ||
      /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value)) throw invalid('请检查文字内容和长度');
  return value.trim();
}
function integer(value, min) {
  if (!Number.isSafeInteger(value) || value < min || value > 100000000) throw invalid('积分或库存数量无效');
  return value;
}
function checkUser(req, store, c, admin) {
  const user = c.requireAuth(req, store);
  if (admin && !isOwnerAdmin(user)) throw invalid('仅限站长访问', 403);
  if (user.isDemo || user.disabledAt || user.deletedAt || user.active === false ||
      ['disabled', 'deleted', 'suspended'].includes(user.status)) throw invalid('当前账号无法使用积分服务', 403);
  return user;
}

function saveReward(store, id, body) {
  fields(body, ['name', 'description', 'costPoints', 'stock', 'enabled', 'archived', 'revision']);
  const old = id && store.pointRewards.find(row => row.id === id && !row.archived);
  if (id && !old) throw invalid('奖品不存在', 404);
  if (id && body.revision !== undefined && body.revision !== (old.revision || 1))
    throw invalid('库存或奖品已变更，请刷新后再编辑', 409);
  const data = {enabled: false, description: '', ...old, ...body};
  if (typeof data.enabled !== 'boolean' || (body.archived !== undefined && (body.archived !== true || !id)))
    throw invalid('奖品状态无效');
  const reward = {id: id || randomUUID(), name: text(data.name, 80, true),
    description: text(data.description, 300), costPoints: integer(data.costPoints, 1),
    stock: integer(data.stock, 0), enabled: data.enabled && !body.archived, archived: !!body.archived,
    revision: old ? (old.revision || 1) + 1 : 1};
  if (old) Object.assign(old, reward);
  else store.pointRewards.push(reward);
  return {reward};
}

function publicOrder({id, rewardId, rewardName, costPoints, status, createdAt, reviewedAt, adminNote}) {
  return {id, rewardId, rewardName, costPoints, status, createdAt, reviewedAt, adminNote};
}

function mine(store, userId, url) {
  const summary = getUserPointsSummary(store, userId, Object.fromEntries(url.searchParams));
  if (url.searchParams.get('summary') === '1') return {balance: summary.balance};
  const rewards = store.pointRewards.filter(row => row.enabled === true && !row.archived);
  const redemptions = store.pointRedemptions.filter(row => row.userId === userId).reverse().map(publicOrder);
  return {...summary, rewards, redemptions};
}
function overview(store) {
  let totalEarned = 0, totalRedeemed = 0;
  for (const row of store.pointLedger || []) {
    if (row.delta < 0 || row.reason === 'refund') totalRedeemed -= row.delta;
    else totalEarned += row.delta;
  }
  const names = new Map(store.users.map(user => [user.id, user.name]));
  const redemptions = store.pointRedemptions.map(order => ({...publicOrder(order),
    userId: order.userId, userName: names.get(order.userId) || order.userId, contactNote: order.contactNote})).reverse();
  const pending = redemptions.filter(order => order.status === 'pending').length;
  return {rewards: store.pointRewards.filter(row => !row.archived), redemptions,
    stats: {totalEarned, totalRedeemed, balance: totalEarned - totalRedeemed, pending}};
}

function redeem(store, userId, body, key) {
  fields(body, ['rewardId', 'contactNote', 'costPoints']);
  const rewardId = text(body.rewardId, 80, true);
  const contactNote = text(body.contactNote ?? '', 400);
  if (key !== undefined && !/^[a-zA-Z0-9._:-]{1,128}$/.test(key)) throw invalid('兑换请求标识无效');
  const requestKey = key && createHash('sha256').update(key).digest('hex');
  const prior = store.pointRedemptions.find(order => order.userId === userId && (requestKey
    ? order.requestKey === requestKey
    : !order.requestKey && order.status === 'pending' && order.rewardId === rewardId && order.contactNote === contactNote));
  if (prior) {
    if (prior.rewardId !== rewardId || prior.contactNote !== contactNote ||
        (body.costPoints !== undefined && prior.costPoints !== body.costPoints)) throw invalid('该请求标识已用于其他兑换', 409);
    return {redemption: publicOrder(prior), replayed: true};
  }
  const reward = store.pointRewards.find(item => item.id === rewardId);
  if (!reward || reward.archived || reward.enabled !== true) throw invalid('奖品已下架', 409);
  if (!Number.isSafeInteger(reward.stock) || reward.stock <= 0) throw invalid('奖品库存不足', 409);
  const costPoints = integer(reward.costPoints, 1);
  if (body.costPoints !== undefined && body.costPoints !== costPoints) throw invalid('兑换积分已调整，请刷新后再试', 409);
  const id = randomUUID();
  if (!appendPointEntry(store, {userId, delta: -costPoints, reason: 'redeem', sourceType: 'redemption',
    sourceId: id, dedupeKey: 'redeem:' + id})) throw invalid('重复兑换', 409);
  reward.stock--;
  reward.revision = (reward.revision || 1) + 1;
  const order = {id, userId, rewardId, rewardName: reward.name, costPoints, contactNote, requestKey,
    status: 'pending', createdAt: new Date().toISOString()};
  store.pointRedemptions.push(order);
  return {redemption: publicOrder(order), replayed: false};
}

function review(store, userId, id, body) {
  fields(body, ['action', 'adminNote']);
  if (!['fulfill', 'reject'].includes(body.action)) throw invalid('请选择已发放或驳回');
  const adminNote = text(body.adminNote ?? '', 400);
  const order = store.pointRedemptions.find(row => row.id === id);
  if (!order) throw invalid('兑换单不存在', 404);
  if (order.status !== 'pending') throw invalid('该兑换单已经审核', 409);
  if (body.action === 'reject') {
    const reward = store.pointRewards.find(row => row.id === order.rewardId);
    if (!reward || !Number.isSafeInteger(reward.stock) || reward.stock < 0) throw invalid('原奖品库存异常', 409);
    if (!appendPointEntry(store, {userId: order.userId, delta: integer(order.costPoints, 1), reason: 'refund',
      sourceType: 'redemption', sourceId: id, dedupeKey: 'refund:' + id})) throw invalid('已退还积分', 409);
    reward.stock++;
    reward.revision = (reward.revision || 1) + 1;
  }
  Object.assign(order, {status: body.action === 'reject' ? 'rejected' : 'fulfilled',
    adminNote, reviewedAt: new Date().toISOString(), reviewedBy: userId});
  return {redemption: publicOrder(order)};
}

export async function handlePoints(req, res, url, c) {
  const path = url.pathname;
  const admin = path.startsWith('/api/admin/');
  const store = c.readStore();
  const actor = checkUser(req, store, c, admin);
  const send = data => c.sendJson(res, 200, data, privateHeaders);
  const get = path === '/api/me/points' || path === '/api/admin/points/overview';
  const redeemPath = path === '/api/me/points/redeem';
  const create = path === '/api/admin/points/rewards';
  const edit = /^\/api\/admin\/points\/rewards\/([\w-]+)$/.exec(path);
  const audit = /^\/api\/admin\/points\/redemptions\/([\w-]+)\/review$/.exec(path);
  if (!get && !redeemPath && !create && !edit && !audit) throw invalid('接口不存在', 404);
  if (req.method !== (get ? 'GET' : edit ? 'PATCH' : 'POST')) throw invalid('请求方式错误', 405);
  const mutate = fn => c.mutateBusinessStore(fresh => {
    if (checkUser(req, fresh, c, admin).id !== actor.id) throw invalid('账号已变更', 403);
    initialize(fresh);
    return fn(fresh);
  });
  if (get) {
    if (admin && (req.headers['sec-fetch-site'] === 'cross-site' ||
      (req.headers.origin && req.headers.origin !== new URL(c.siteOrigin || url.origin).origin))) throw invalid('仅限本站访问', 403);
    const render = current => admin ? overview(current) : mine(current, actor.id, url);
    if (store.pointRewards === undefined || store.pointRedemptions === undefined) return send(mutate(render));
    initialize(store);
    return send(render(store));
  }
  requireSameOrigin(req, url, c.siteOrigin, {requireJson: true});
  const body = await c.readBody(req, 8192);
  return send(mutate(fresh => {
    if (redeemPath) return redeem(fresh, actor.id, body, req.headers['idempotency-key']);
    if (audit) return review(fresh, actor.id, audit[1], body);
    return saveReward(fresh, edit?.[1], body);
  }));
}

import test from 'node:test';
import assert from 'node:assert/strict';
import {scryptSync} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {startTestServer} from '../helpers/test-server.mjs';

const password = 'PointsTest42!';
const users = ['owner', 'other', 'demo', 'member', 'empty'].map(id => ({
  id, name: '3200969770', email: (id === 'owner' ? '3200969770' : id) + '@example.test',
  isAdmin: ['owner', 'other', 'demo'].includes(id), isDemo: id === 'demo',
  passwordSalt: id, passwordHash: scryptSync(password, id, 64).toString('hex')
}));
const me = '/api/me/points', admin = '/api/admin/points/', shop = admin + 'rewards';

async function setup(t, seed = {}) {
  const server = await startTestServer({businessFixture: {users, sellers: [], demands: [], rooms: [],
    messages: [], orders: [], portfolios: [], pointLedger: [{id:'earned', userId:'member', delta:100,
    reason:'post', sourceType:'post', sourceId:'example', dedupeKey:'post:example',
    createdAt:'2026-12-01T00:00:00.000Z'}], ...seed}});
  t.after(server.stop);
  const cookies = {};
  const disk = () => JSON.parse(readFileSync(server.paths.business));
  async function api(path, user, method = 'GET', body, status = 200, key, origin = server.baseUrl) {
    const response = await fetch(server.baseUrl + path, {method, headers: {origin,
      'content-type':'application/json', cookie:cookies[user] || '', ...(key ? {'Idempotency-Key':key} : {})},
      body: JSON.stringify(body)});
    const result = await response.json();
    assert.equal(response.status, status, path + ' ' + JSON.stringify(result));
    if (path === '/api/auth/login') cookies[user] = response.headers.getSetCookie().map(x=>x.split(';')[0]).join('; ');
    else if (status === 200) assert.match(response.headers.get('cache-control'), /no-store/);
    return result;
  }
  for (const user of users) await api('/api/auth/login', user.id, 'POST', {identifier:user.email, password});
  return {api, disk};
}

test('owner-only management, origin checks, zero-stock defaults, empty catalogue preserved', async t => {
  const {api, disk} = await setup(t);
  await api(me, null, 'GET', undefined, 401);
  for (const user of ['other','demo','member']) {
    await api(admin+'overview', user, 'GET', undefined, 403);
    await api(shop, user, 'POST', {}, 403);
    await api(shop+'/compute', user, 'PATCH', {}, 403);
    await api(admin+'redemptions/x/review', user, 'POST', {}, 403);
  }
  assert.equal(disk().pointRewards, undefined);
  const first = await api(me, 'member');
  assert.deepEqual(first.rewards.map(r=>[r.costPoints, r.stock]), [[100,0],[200,0],[500,0]]);
  assert.equal(disk().pointRewards.length, 3);
  await api(shop, 'owner', 'POST', {}, 403, null, 'https://other.example');
  await api(me+'/redeem', 'member', 'POST', {rewardId:'compute'}, 403, null, 'https://other.example');
  await api(me+'/redeem', 'member', 'POST', {rewardId:'compute'}, 409);
  await api(shop+'/compute', 'owner', 'PATCH', {stock:-1}, 400);
  await api(shop+'/compute', 'owner', 'PATCH', {costPoints:0}, 400);
  await api(shop+'/compute', 'owner', 'PATCH', {stock:2, enabled:false}, 200);
  await api(me+'/redeem', 'member', 'POST', {rewardId:'compute'}, 409);
  assert.equal((await api(me,'member')).rewards.length, 2);
  const empty = await setup(t, {pointRewards:[]});
  assert.deepEqual((await empty.api(me, 'member')).rewards, []);
  assert.deepEqual(empty.disk().pointRewards, []);
});

test('a redemption spends once, preserves its price, and can be refunded only once', async t => {
  const {api, disk} = await setup(t);
  const {reward} = await api(shop, 'owner', 'POST', {name:'奖励', description:'已确认库存',
    stock:1, costPoints:100, enabled:true});
  const body = {rewardId:reward.id, contactNote:'private-note'};
  const redeem = (key, status = 200) => api(me+'/redeem','member','POST',body,status,key);
  await api(me+'/redeem', 'empty', 'POST', body, 409, 'repeat');
  const attempts = await Promise.all(Array.from({length:5},()=>redeem('repeat')));
  const order = attempts[0].redemption;
  assert.equal(attempts.filter(row=>!row.replayed).length, 1);
  assert.equal(new Set(attempts.map(row=>row.redemption.id)).size, 1);
  assert.equal(disk().pointLedger.length, 2);
  assert.equal(disk().pointRewards.at(-1).stock, 0);
  await redeem('second', 409);
  await api(me+'/redeem', 'member', 'POST', {...body, contactNote:'different'}, 409, 'repeat');
  const pending = await api(me, 'member');
  assert.deepEqual([pending.balance,pending.totalEarned,pending.totalRedeemed],[0,100,100]);
  assert.equal((await api(me,'empty')).redemptions.length,0);
  assert.ok(!JSON.stringify(pending).includes('private-note'));
  assert.equal((await api(admin+'overview','owner')).redemptions[0].contactNote,'private-note');
  const review = admin+'redemptions/'+order.id+'/review';
  await api(shop+'/'+reward.id,'owner','PATCH',{revision:1,stock:10},409);
  await api(shop+'/'+reward.id,'owner','PATCH',{name:'新名称',costPoints:200});
  await api(shop+'/'+reward.id,'owner','PATCH',{archived:true});
  await api(review,'owner','POST',{action:'reject',adminNote:'无法发放'});
  await api(review,'owner','POST',{action:'reject'},409);
  await api(review,'owner','POST',{action:'fulfill'},409);
  assert.equal((await redeem('repeat')).redemption.status, 'rejected');
  const next = await api(me,'member');
  assert.deepEqual([next.balance,next.totalEarned,next.totalRedeemed],[100,100,0]);
  assert.equal(next.redemptions[0].rewardName,'奖励');
  assert.equal(next.redemptions[0].adminNote,'无法发放');
  assert.equal(disk().pointRewards.at(-1).stock, 1);
  assert.deepEqual(disk().pointLedger.map(row=>row.delta), [100,-100,100]);
  assert.equal((await api(admin+'overview','owner')).stats.totalRedeemed,0);
  await api(shop+'/compute','owner','PATCH',{stock:2});
  const sent = await api(me+'/redeem','member','POST',{rewardId:'compute'});
  await api(me+'/redeem','member','POST',{rewardId:'compute'},409,'unique2');
  await api(admin+'redemptions/'+sent.redemption.id+'/review','owner','POST',{action:'fulfill'});
  await api(admin+'redemptions/'+sent.redemption.id+'/review','owner','POST',{action:'reject'},409);
  assert.equal((await api(me,'member')).redemptions[0].status,'fulfilled');
  assert.equal(disk().pointRewards[0].stock,1);
});

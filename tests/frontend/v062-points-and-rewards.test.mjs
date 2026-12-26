import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {renderAdminConsole} from '../../src/pages/admin-console.js';
import {renderCreatorProfileBody, renderUnifiedProfile} from '../../src/pages/creator-profile.js';
import {renderWorksHub} from '../../src/pages/works-hub.js';
import {renderWorkDetailBody} from '../../src/pages/work-detail.js';

const createdAt = '2026-12-01T09:00:00Z';
const creator = {id:'author',name:'Alice'};
const reward = {id:'r',name:'体验券<script>',description:'<b>','enabled':true,stock:1,costPoints:100};
const data = {balance:100, totalEarned:120,totalRedeemed:20, page:1,pageSize:20,total:21,
  rewards:[reward,{...reward,id:'zero',stock:0},{...reward,id:'cost',costPoints:120}],
  items:[{reason:'refund',delta:10,createdAt}],
  redemptions:[{id:'r1',rewardName:'<name>',costPoints:10,status:'pending',createdAt,
    userName:'<user>',contactNote:'<private>',adminNote:'<note>'}]};

test('only the owner sees the personal balance, reward rules, history and contact form', async () => {
  const user = {...creator};
  const get = async (path, query) => {
    if (path === '/api/me/points') return query.summary ? {balance:100} : data;
    if (path === '/api/public/creators/author') return {creator};
    assert.fail(path);
  };
  const profile = await renderUnifiedProfile({}, {get,user});
  assert.match(profile,/积分余额 100/);
  assert.match(profile,/view=profile&amp;section=points/);
  assert.doesNotMatch(renderCreatorProfileBody({creator},{viewerId:'other'}),/积分与兑换|积分余额/);
  const page = await renderUnifiedProfile({section:'points'}, {user,get});
  assert.match(page,/如何获得积分/);
  assert.match(page,/立即兑换/);
  assert.match(page,/暂时缺货/);
  assert.match(page,/还差 20 分/);
  assert.match(page,/驳回退分/);
  assert.match(page,/下一页/);
  assert.match(page,/name="contactNote"/);
  assert.doesNotMatch(page,/<script>|<b>|<name>|<note>|private|onerror=|onclick=/);
  const drawer = readFileSync(new URL('../../src/modules/mobile-drawer.js', import.meta.url),'utf8');
  assert.match(drawer,/data-drawer-balance/);
  assert.match(drawer,/积分与兑换/);
});

test('owner sees a fourth console tab, escaped inventory, contact notes and review actions', async () => {
  const html = await renderAdminConsole({tab:'points'}, {user:{canAccessAdminConsole:true},get:async path => {
    assert.equal(path,'/api/admin/points/overview');
    return {...data,stats:{pending:1,totalEarned:120,totalRedeemed:20}};
  }});
  assert.equal(html.match(/data-console-tab=/g).length,4);
  assert.match(html,/积分与奖励/);
  assert.match(html,/新增奖品/);
  assert.match(html,/删除奖品/);
  assert.match(html,/&lt;private&gt;/);
  assert.match(html,/标记已发放/);
  assert.match(html,/驳回退分/);
  assert.doesNotMatch(html,/<script>|<b>|<private>|<user>|<name>|<note>|onclick=|onerror=/);
});

test('ranking, work card and detail use points, stars and usage, while distinguishing pinned runtime', async () => {
  const id = 'work_42424242-4242-4242-8242-424242424242';
  const work = {id,title:'示例',summary:'案例介绍',category:'coding',subCategory:'agent',type:'app',
    author:creator,authorId:creator.id,stats:{},starsCount:2,usesCount:20,points:80,pointsRank:9,
    hostedEligible:true,canTryOnPlatform:true,runtimeStatus:'static_sandbox',packageFile:{id:'pkg'},
    sandboxUrl:'/sandbox/works/'+id+'/index.html'};
  const hub = await renderWorksHub({}, {get:async path => path.includes('leaderboard') ?
    {top5:[work]} : {items:path.includes('works') ? [work] : []}});
  assert.match(hub,/积分实时排行/);
  assert.match(hub,/pt-card-score.*80 积分/);
  assert.match(hub,/★ 2/);
  assert.match(hub,/使用人数 20/);
  assert.match(hub,/Top 10 服务器直接运行/);
  const detail = renderWorkDetailBody({work,author:creator});
  assert.match(detail,/data-work-points>80/);
  assert.match(detail,/Top 10 服务器直接运行/);
  const pinned = renderWorkDetailBody({work:{...work,deploymentMode:'pinned'},author:creator});
  assert.match(pinned,/站长精选/);
  assert.doesNotMatch(pinned,/Top 10 服务器直接运行/);
});

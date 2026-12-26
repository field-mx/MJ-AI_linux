import {h, link} from '../modules/shared-ui.js';
import {clientId} from '../modules/client-id.js';
import {request} from '../modules/api-client.js';

const amounts = n => Number(n || 0).toLocaleString('zh-CN');
const when = value => new Date(value).toLocaleString('zh-CN', {timeZone: 'Asia/Shanghai', hour12: false});
const labels = {post: '发布帖子', work_approve: '案例过审', view_bucket: '有效浏览', use: '案例被使用',
  like: '收到点赞或打星', redeem: '兑换奖励', refund: '驳回退分'};
const states = {pending: '待发放', fulfilled: '已发放', rejected: '已驳回，积分已退还'};
const rules = [
  ['发布公开帖子', '+10', '每天最多 30 分'],
  ['案例通过审核', '+50', '每件案例一次'],
  ['帖子或案例每满 10 次有效浏览', '+1', '每篇或每件每天最多 20 分'],
  ['案例被体验、下载或复制提示词', '+2', '每件每天最多 40 分'],
  ['收到帖子点赞或案例打星', '+3', '每人每篇或每件一次']
];

function orders(list, admin = false) {
  return list.length ? list.map(order => `<article class="pt-order">
    <div class="pt-row"><strong>${h(order.rewardName)}</strong><span>${h(states[order.status])}</span></div>
    <small>${amounts(order.costPoints)} 积分 · ${h(when(order.createdAt))}</small>
    ${admin ? `<p>${h(order.userName)}（${h(order.userId)}）</p><p>联系备注　${h(order.contactNote || '未填写')}</p>` : ''}
    ${order.adminNote ? `<p>审核备注　${h(order.adminNote)}</p>` : ''}
    ${admin && order.status === 'pending' ? `<form class="pt-review" data-review-id="${h(order.id)}">
      <label>审核备注（用户可见）<input name="adminNote" maxlength="400" autocomplete="off"></label>
      <div class="pt-row"><button type="submit" class="secondary-button" value="reject">驳回退分</button>
      <button type="submit" class="primary-button" value="fulfill">标记已发放</button></div></form>` : ''}
  </article>`).join('') : '<p class="pt-muted">暂无兑换记录</p>';
}

function rewardCard(row, balance) {
  const missing = row.costPoints - balance;
  const action = !row.stock ? '暂时缺货' : missing > 0 ? '还差 ' + amounts(missing) + ' 分' : '立即兑换';
  return `<article class="pt-reward"><h3>${h(row.name)}</h3><p>${h(row.description)}</p>
    <div class="pt-row"><strong>${amounts(row.costPoints)} 积分</strong><small>库存 ${amounts(row.stock)}</small></div>
    <button type="button" class="primary-button" data-redeem-id="${h(row.id)}" data-redeem-cost="${h(row.costPoints)}"
      ${!row.stock || missing > 0 ? 'disabled' : ''}>${h(action)}</button></article>`;
}

export function pointPanel(data) {
  const {balance, totalEarned, totalRedeemed, rewards, items, redemptions, page, pageSize, total} = data;
  const pageLink = (title, n) => link(title, {view: 'profile', section: 'points', page: n}, 'secondary-button');
  return `<section class="points-center" data-point-center>
    <header class="pt-row"><h1>积分与兑换</h1>${link('返回个人主页', {view: 'profile'}, 'secondary-button')}</header>
    <div class="pt-summary"><div>积分余额<strong>${amounts(balance)}</strong></div>
      <div>累计获得<strong>${amounts(totalEarned)}</strong></div><div>累计兑换<strong>${amounts(totalRedeemed)}</strong></div></div>
    <p class="pt-feedback" role="status"></p>
    <section><h2>可兑换奖励</h2><div class="pt-catalog">${rewards.map(row => rewardCard(row, balance)).join('') ||
      '<p class="pt-muted">暂无上架奖品</p>'}</div></section>
    <details class="pt-rules"><summary>如何获得积分</summary>
      <table><thead><tr><th>行为</th><th>积分</th><th>限制</th></tr></thead>
      <tbody>${rules.map(row => `<tr>${row.map(cell => `<td>${cell}</td>`).join('')}</tr>`).join('')}</tbody></table>
      <p>浏览和使用各按访客 24 小时去重。本人互动不计分，每天北京时间零点重置上限。</p></details>
    <div class="pt-history"><section><h2>积分流水</h2>
      ${items.map(item => `<div class="pt-row pt-entry"><div>${h(labels[item.reason] || '积分变动')}
        <small>${h(when(item.createdAt))}</small></div><strong>${item.delta > 0 ? '+' : ''}${amounts(item.delta)}</strong></div>`).join('') ||
        '<p class="pt-muted">发布首篇公开帖子，可获得 10 积分。</p>'}
      <nav class="pt-row" aria-label="积分流水分页">${page > 1 ? pageLink('上一页', page - 1) : ''}
        ${page * pageSize < total ? pageLink('下一页', page + 1) : ''}</nav></section>
      <section><h2>兑换记录</h2>${orders(redemptions)}</section></div>
    <dialog class="pt-dialog" aria-labelledby="pt-confirm">
      <form><h2 id="pt-confirm">确认兑换</h2><p data-choice></p>
      <label>联系备注（选填）<textarea name="contactNote" rows="3" maxlength="400" autocomplete="off"></textarea></label>
      <small>仅站长可查看，方便联系发放。请勿填写密码或验证码。</small>
      <p role="alert"></p><div class="pt-row"><button type="button" class="secondary-button" data-cancel>取消</button>
        <button type="submit" class="primary-button">确认兑换</button></div></form>
    </dialog></section>`;
}

export function mountPoints(root, signal) {
  const area = root.querySelector('[data-point-center]');
  if (!area) return;
  const dialog = area.querySelector('dialog'), form = dialog.querySelector('form');
  const submit = form.querySelector('[type=submit]'), cancel = form.querySelector('[data-cancel]');
  const error = form.querySelector('[role=alert]');
  let rewardId, costPoints, key, redeemed = false;
  area.addEventListener('click', event => {
    const button = event.target.closest('[data-redeem-id]');
    if (!button || submit.disabled) return;
    rewardId = button.dataset.redeemId;
    costPoints = Number(button.dataset.redeemCost);
    key = clientId();
    form.reset();
    error.textContent = '';
    dialog.querySelector('[data-choice]').textContent = '使用 ' + amounts(costPoints) + ' 积分兑换「' +
      button.closest('article').querySelector('h3').textContent + '」';
    dialog.showModal();
  });
  cancel.addEventListener('click', () => dialog.close());
  dialog.addEventListener('cancel', event => { if (submit.disabled) event.preventDefault(); });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (submit.disabled || !rewardId) return;
    submit.disabled = cancel.disabled = true;
    try {
      const body = {rewardId, costPoints, contactNote: form.elements.contactNote.value.trim()};
      await request('/api/me/points/redeem', {method: 'POST', headers: {'Idempotency-Key': key},
        body: JSON.stringify(body), signal});
      redeemed = true;
      const data = await request('/api/me/points', {signal});
      if (signal.aborted || !area.isConnected) return;
      dialog.close();
      area.outerHTML = pointPanel(data);
      mountPoints(root, signal);
      const notice = root.querySelector('.pt-feedback');
      notice.textContent = '兑换申请已提交，剩余 ' + amounts(data.balance) + ' 积分。';
      notice.scrollIntoView({block: 'nearest'});
    } catch (err) {
      if (signal.aborted) return;
      if (redeemed) {
        dialog.close();
        area.querySelector('.pt-feedback').textContent = '已提交兑换，请刷新页面查看余额和订单。';
        area.querySelectorAll('[data-redeem-id]').forEach(button => button.disabled = true);
      } else error.textContent = err.message;
    } finally { submit.disabled = cancel.disabled = false; }
  });
}

function editor(row) {
  const existing = Boolean(row.id);
  return `<details class="pt-editor"><summary>${existing ? h(row.name) : '新增奖品'}
      ${existing ? `<small>${row.enabled ? '已上架' : '已下架'} · ${amounts(row.costPoints)} 积分 · 库存 ${amounts(row.stock)}</small>` : ''}
    </summary>
    <form data-reward-id="${h(row.id || '')}" data-revision="${h(row.revision || 1)}">
      <label>奖品名称<input required name="name" maxlength="80" value="${h(row.name || '')}"></label>
      <label>简介<textarea name="description" rows="2" maxlength="300">${h(row.description || '')}</textarea></label>
      <div class="ac-pair">
        <label>所需积分<input name="costPoints" type="number" required min="1" max="100000000" value="${h(row.costPoints ?? '')}"></label>
        <label>库存<input name="stock" type="number" required min="0" max="100000000" value="${h(row.stock ?? 0)}"></label>
      </div>
      <label class="ac-switch"><input name="enabled" type="checkbox" ${row.enabled ? 'checked' : ''}>上架奖品</label>
      <div class="pt-row"><button type="submit" class="primary-button" value="save">保存奖品</button>
        ${existing ? '<button type="submit" class="secondary-button" value="archive" formnovalidate>删除奖品</button>' : ''}</div>
    </form></details>`;
}

export function adminPoints({stats, rewards, redemptions}) {
  return `<div data-points-admin><div class="ac-metrics">
    <div class="ac-metric"><span>累计发放积分</span><strong>${amounts(stats.totalEarned)}</strong></div>
    <div class="ac-metric"><span>已兑换积分</span><strong>${amounts(stats.totalRedeemed)}</strong></div>
    <div class="ac-metric"><span>待发放订单</span><strong>${amounts(stats.pending)}</strong></div>
  </div>
  <div class="ac-pair">
    <section class="ac-panel"><h2>奖品库</h2><p>确认可发放数量后再补充库存。删除奖品会保留历史订单。</p>
      ${editor({})}${rewards.map(editor).join('')}</section>
    <section class="ac-panel"><h2>兑换审核</h2>${orders(redemptions.filter(row => row.status === 'pending'), true)}
      <details><summary>已审核订单</summary>${orders(redemptions.filter(row => row.status !== 'pending'), true)}</details>
    </section>
  </div></div>`;
}

export function mountAdminPoints(container, signal, report) {
  let busy = false;
  const base = '/api/admin/points/';
  container.addEventListener('submit', async event => {
    const form = event.target;
    event.preventDefault();
    if (busy) return;
    const action = event.submitter?.value;
    const {reviewId, rewardId, revision} = form.dataset;
    const data = new FormData(form);
    let path, payload;
    if (reviewId) {
      if (!['fulfill', 'reject'].includes(action)) return;
      if (!confirm(action === 'reject' ? '驳回该兑换并退还积分和库存？' : '确认奖品已发放给该用户？')) return;
      path = 'redemptions/' + encodeURIComponent(reviewId) + '/review';
      payload = {action, adminNote: data.get('adminNote')};
    } else {
      if (action === 'archive' && !confirm('确认删除奖品并保留历史订单？')) return;
      path = 'rewards' + (rewardId ? '/' + encodeURIComponent(rewardId) : '');
      payload = action === 'archive' ? {archived: true} : {name: data.get('name'), description: data.get('description'),
        costPoints: Number(data.get('costPoints')), stock: Number(data.get('stock')), enabled: data.has('enabled')};
      if (rewardId) payload.revision = Number(revision);
    }
    busy = true;
    container.inert = true;
    let saved = false;
    try {
      await request(base + path, {method: rewardId ? 'PATCH' : 'POST', body: JSON.stringify(payload), signal});
      saved = true;
      const next = await request(base + 'overview', {signal});
      if (signal.aborted) return;
      container.innerHTML = adminPoints(next);
      report(reviewId ? '兑换单已审核。' : '奖品库已更新。', true);
    } catch (err) {
      if (!signal.aborted) report(saved ? '已保存，请刷新数据查看最新结果。' : err.message, false);
    } finally {
      busy = false;
      container.inert = false;
    }
  });
}

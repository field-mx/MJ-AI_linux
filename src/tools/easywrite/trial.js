const api = '/api/easywrite';
const el = id => document.getElementById(id);
const access = el('trial-access');
const settings = el('trial-settings');
const mode = el('trial-mode');
const limitField = el('trial-limit');
const feedback = el('trial-save-status');
const avatar = el('trial-avatar');

export function mountTrial(onChange) {
  let state;
  let lastRequest = 0;
  let verificationFailed = false;

  function syncLimitField() {
    const limited = mode.value === 'limited';
    el('trial-limit-field').hidden = !limited;
    limitField.disabled = !limited;
    limitField.required = limited;
  }

  function render(next, resetSettings = false) {
    const previous = state;
    state = next;
    const {author, canConfigure, limit, remaining, viewerId} = state ?? {};
    const name = author ? author.name || '创作者' : state ? '尚未绑定上传者' : '暂无法读取上传者';
    el('trial-author-name').textContent = name;
    el('trial-avatar-initial').textContent = author ? Array.from(name)[0] : '—';
    const avatarUrl = author?.avatarUrl ?? null;
    if (avatar.getAttribute('src') !== avatarUrl) {
      avatar.hidden = true;
      if (avatarUrl) avatar.src = avatarUrl;
      else avatar.removeAttribute('src');
    }
    const authorLink = el('trial-author-link');
    authorLink.hidden = !author;
    if (author) authorLink.href = '/?view=creator&id=' + encodeURIComponent(author.id);
    else authorLink.removeAttribute('href');
    const signature = el('trial-signature');
    signature.textContent = author?.signature ?? '';
    signature.hidden = !signature.textContent;

    const offline = navigator.onLine === false;
    const limited = limit > 0;
    const blocked = limit === 0 || limited && (!viewerId || remaining === 0);
    access.textContent = !state ? '暂无法核对试用规则'
      : limit === null ? '公式识别完全开放'
      : limit === 0 ? '在线公式识别已关闭'
      : viewerId ? '此账号剩余 ' + remaining + ' / ' + limit + ' 次'
      : '每个账号可累计识别 ' + limit + ' 次';
    const networkNote = el('trial-network');
    networkNote.textContent = offline && !state?.offlineAllowed ? '请联网确认试用权限。画板和 PNG 导出可继续使用。'
      : verificationFailed ? '暂时无法核对试用权限，请刷新重试。'
      : limit === 0 ? '画板和 PNG 导出可继续使用。'
      : limited ? '限次试用需登录并手动识别。'
      : author ? '识别前需联网确认上传者的权限设置。'
      : '';
    networkNote.hidden = !networkNote.textContent;
    el('trial-login').hidden = !limited || Boolean(viewerId);
    el('trial-refresh').hidden = !blocked && !verificationFailed;
    el('automatic-control').hidden = limit !== null || offline && !state?.offlineAllowed;
    if (el('automatic-control').hidden) el('automatic').checked = false;

    settings.hidden = !canConfigure;
    if (!canConfigure) {
      settings.open = false;
      feedback.textContent = '';
    } else if (resetSettings || previous?.viewerId !== viewerId || previous?.limit !== limit) {
      mode.value = limit === null ? 'open' : limited ? 'limited' : 'closed';
      limitField.value = limited ? String(limit) : '';
      syncLimitField();
    }
    onChange();
  }

  async function request(path, {method = 'GET', body} = {}) {
    const id = ++lastRequest;
    const response = await fetch(path, {
      method,
      body: body === undefined ? undefined : JSON.stringify(body),
      headers: body === undefined ? undefined : {'content-type': 'application/json'},
      credentials: 'same-origin',
      cache: 'no-store',
      signal: AbortSignal.timeout(10000)
    });
    const data = await response.json();
    if (id === lastRequest && Object.hasOwn(data, 'limit')) {
      verificationFailed = false;
      render(data, method === 'PUT');
    }
    return {response, data};
  }

  async function refresh() {
    if (navigator.onLine === false) {
      render(state);
      return null;
    }
    try {
      const {response, data} = await request(api);
      if (response.ok && Object.hasOwn(data, 'limit')) return data;
    } catch {
      // Treat a failed online check as unavailable, even if the previous rule was open.
    }
    verificationFailed = true;
    render(state);
    return null;
  }

  async function authorize(body) {
    const {response, data} = await request(api + '/recognitions', {method: 'POST', body});
    if (response.status >= 500 || !Object.hasOwn(data, 'limit')) throw new Error('无法确认试用权限');
    return response.ok ? '' : data.error || '暂无法使用在线公式识别。';
  }

  avatar.addEventListener('load', () => { avatar.hidden = false; });
  avatar.addEventListener('error', () => { avatar.hidden = true; });
  mode.addEventListener('change', syncLimitField);
  el('trial-refresh').addEventListener('click', refresh);
  window.addEventListener('focus', refresh);
  window.addEventListener('online', refresh);
  window.addEventListener('offline', () => render(state));
  window.addEventListener('pageshow', event => { if (event.persisted) refresh(); });
  el('trial-settings-form').addEventListener('submit', async event => {
    event.preventDefault();
    const button = el('trial-save');
    button.disabled = true;
    feedback.textContent = '';
    const limit = mode.value === 'open' ? null : mode.value === 'limited' ? limitField.valueAsNumber : 0;
    try {
      const {response, data} = await request(api, {method: 'PUT', body: {limit}});
      if (response.ok) feedback.textContent = '已保存试用规则。';
      else {
        await refresh();
        feedback.textContent = data.error || '保存试用规则失败。';
      }
    } catch {
      feedback.textContent = '暂无法确认保存结果，请联网刷新。';
    } finally {
      button.disabled = false;
    }
  });
  return {authorize, refresh, get state() { return state; }};
}

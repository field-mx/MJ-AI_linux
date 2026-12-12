import {creatorCardData, mountCreatorBio} from './dock/work-creator.js?v=0.33.0';

const api = '/api/easywrite';
const el = id => document.getElementById(id);
const access = el('trial-access');
const settings = el('trial-settings');
const mode = el('trial-mode');
const limitField = el('trial-limit');
const feedback = el('trial-save-status');
const follow = el('trial-follow');
const message = el('trial-message');
const interactionStatus = el('trial-interaction-status');
const avatarImage = /^\/api\/public\/community\/avatars\/[A-Za-z0-9-]{1,64}\?v=[^/]+$/;
const bannerImage = /^\/api\/public\/community\/media\/[A-Za-z0-9_-]{1,80}$/;
const schoolImage = /^\/assets\/schools\/[A-Za-z0-9_-]+\.png$/;
let releaseBio;

function authorText(id, value) {
  const target = el(id);
  target.textContent = value || '';
  target.hidden = !target.textContent;
}

function loadImage(id, path, pattern) {
  const image = el(id);
  if (!pattern.test(path ?? '')) {
    image.hidden = true;
    image.removeAttribute('src');
  } else if (image.getAttribute('src') !== path) {
    image.hidden = true;
    image.src = path;
  }
}

function renderList(id, children) {
  const list = el(id);
  list.replaceChildren(...children);
  list.hidden = children.length === 0;
}

function renderAuthor(author, own) {
  releaseBio?.();
  const panel = el('trial-author');
  panel.hidden = !author;
  if (!author) return;

  const name = author.name || '创作者';
  authorText('trial-author-name', name);
  authorText('trial-avatar-initial', Array.from(name)[0]);
  authorText('trial-school', [author.schoolName, author.major].filter(Boolean).join(' · '));
  authorText('trial-headline', author.headline);
  authorText('trial-signature', author.signature === author.headline ? '' : author.signature);
  const {theme, tags, links, bio, works} = creatorCardData(author);
  authorText('trial-bio', bio);
  el('trial-about').hidden = !own && !bio;
  el('trial-add-bio').hidden = !own || Boolean(bio);
  el('trial-banner').dataset.theme = theme;
  releaseBio = mountCreatorBio(panel);
  el('trial-emblem').alt = author.schoolName ? author.schoolName + '校徽' : '';
  loadImage('trial-banner-image', author.bannerImageUrl, bannerImage);
  loadImage('trial-avatar', author.avatarUrl, avatarImage);
  loadImage('trial-emblem', author.schoolEmblemUrl, schoolImage);

  renderList('trial-tags', tags.map(label => {
    const item = document.createElement('li');
    item.textContent = label;
    return item;
  }));
  renderList('trial-links', links.map(({label, url}) => {
    const link = document.createElement('a');
    link.href = url;
    link.textContent = label;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    const item = document.createElement('li');
    item.append(link);
    return item;
  }));
  el('trial-other').hidden = works.length === 0;
  renderList('trial-other-list', works.map(work => {
    const item = document.createElement('li');
    const link = document.createElement('a');
    link.href = '/?view=work&id=' + encodeURIComponent(work.workCode || work.id);
    link.textContent = work.title;
    const stars = document.createElement('span');
    stars.textContent = '★ ' + (work.starsCount ?? 0);
    item.append(link, stars);
    return item;
  }));

  const target = encodeURIComponent(author.id);
  el('trial-author-link').href = '/?view=creator&id=' + target;
  el('trial-help').href = '/?view=direct-help&target=' + target;
}

function syncFollowing(author) {
  const stats = author?.stats;
  const following = Boolean(author?.viewerState?.following);
  const followers = el('trial-followers-count');
  const nextCount = String(stats?.followersCount ?? 0);
  if (followers.textContent !== nextCount) followers.textContent = nextCount;
  el('trial-following-count').textContent = stats?.followingCount ?? 0;
  el('trial-works-count').textContent = stats?.worksCount ?? 0;
  el('trial-likes-count').textContent = stats?.likesAndFavoritesCount ?? 0;
  follow.textContent = following ? '已关注' : '关注';
  follow.setAttribute('aria-pressed', String(following));
}

for (const id of ['trial-banner-image', 'trial-avatar', 'trial-emblem']) {
  const image = el(id);
  image.addEventListener('load', () => { image.hidden = false; });
  image.addEventListener('error', () => { image.hidden = true; });
}

export function mountTrial(onChange) {
  let state;
  let lastRequest = 0;
  let verificationFailed = false;
  let profileKey;
  let followPending = false;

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
    const profile = author && {...author};
    if (profile) {
      delete profile.stats;
      delete profile.viewerState;
    }
    const own = Boolean(author && author.id === viewerId);
    const nextProfileKey = JSON.stringify([profile, own]);
    if (profileKey !== nextProfileKey) {
      renderAuthor(author, own);
      profileKey = nextProfileKey;
    }
    if (!followPending) syncFollowing(author);
    el('trial-visitor-actions').hidden = own;
    el('trial-author-edit').hidden = !own;
    if (previous?.author?.id !== author?.id || previous?.viewerId !== viewerId) {
      interactionStatus.textContent = '';
    }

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
    onChange(state);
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

  function signIn() {
    window.open(el('trial-login').href, '_blank', 'noopener');
    interactionStatus.textContent = '请先登录，再回到 EasyWrite。';
  }

  async function interact(button, url, options, onSuccess) {
    interactionStatus.textContent = '';
    button.disabled = true;
    try {
      const response = await fetch(url, {...options, credentials: 'same-origin', signal: AbortSignal.timeout(10000)});
      if (response.status === 401) {
        interactionStatus.textContent = '登录已过期，请重新登录。';
        el('trial-login').hidden = false;
        return;
      }
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || '操作失败，请重试。');
      onSuccess(data);
    } catch (error) {
      interactionStatus.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  }

  follow.addEventListener('click', async () => {
    const {author, viewerId} = state ?? {};
    if (!author) return;
    if (!viewerId) {
      signIn();
      return;
    }
    const following = follow.getAttribute('aria-pressed') === 'true';
    followPending = true;
    await interact(follow, '/api/me/follows/' + encodeURIComponent(author.id), {
      method: following ? 'DELETE' : 'POST'
    }, data => {
      if (state?.author?.id !== author.id || state?.viewerId !== viewerId) return;
      state.author.viewerState.following = data.following;
      state.author.stats.followersCount = data.followersCount;
      interactionStatus.textContent = data.following ? '已关注作者。' : '已取消关注。';
    });
    followPending = false;
    syncFollowing(state?.author);
    // A trial-status request already in flight may have read the old follow state.
    void refresh();
  });

  message.addEventListener('click', () => {
    const {author, viewerId} = state ?? {};
    if (!author) return;
    if (!viewerId) {
      signIn();
      return;
    }
    void interact(message, '/api/me/direct-messages', {
      method: 'POST',
      headers: {'content-type': 'application/json'},
      body: JSON.stringify({targetUserId: author.id})
    }, data => {
      window.location.assign('/?view=rooms&room=' + encodeURIComponent(data.room.id));
    });
  });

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

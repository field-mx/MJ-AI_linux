import {syncThemeButtons, toggleSiteTheme} from './site-theme.js';
import {deriveDockTheme} from './theme-contrast.js';
import {mountMobileDrawer} from './mobile-drawer.js';

const baseRoutes = {
  works: 'works', applications: 'info', news: 'info', community: 'community', users: 'users',
  tasks: 'market', models: 'models', rankings: 'rankings'
};
const scopeLabels = {
  works: '应用案例', applications: '检索资料', news: '资讯', community: '社区帖子', users: '用户名',
  tasks: '任务', models: '模型', rankings: '榜单'
};
const dockVariables = Object.keys(deriveDockTheme('#ffffff', '#28543d'));

export function searchPlaceholderForScope(scope) {
  if (scope === 'works') return '描述你想解决的问题，支持自然语言搜全网案例…';
  if (scope === 'users') return '搜索用户名';
  return '搜索';
}

export function dockSearchRoute(scope, q) {
  if (scope === 'works') q = String(q || '').normalize('NFKC').trim();
  const work = scope !== 'users' ? /^\s*mj\s*:?\s*(\d{4})\s*\.?\s*(\d{5})\s*$/i.exec(q) : null;
  if (work) return {view: 'work', id: 'MJ:' + work[1] + '.' + work[2]};
  const view = Object.hasOwn(baseRoutes, scope) ? baseRoutes[scope] : 'info';
  if (scope === 'works') return {view: 'works', ...(q ? {q} : {})};
  return {view, ...(scope === 'applications' ? {mode: 'search'} : {}), ...(q ? {q} : {})};
}

function initial(user) {
  return [...(user?.name?.trim() || '觅')][0];
}

function avatar(node, user, fallback, doc) {
  const src = user?.avatarUrl || (user?.hasAvatar
    ? '/api/avatar/' + encodeURIComponent(user.id) + '?v=' + encodeURIComponent(user.avatarAt || '')
    : '');
  const key = src + '|' + fallback;
  if (node.dataset.avatarKey === key) return;
  node.dataset.avatarKey = key;
  node.textContent = fallback;
  if (!/^\/api\/avatar\/[a-zA-Z0-9-]{1,64}(?:\?v=[a-zA-Z0-9%._:~-]*)?$/.test(src)) return;
  const image = doc.createElement('img');
  image.alt = '';
  image.decoding = 'async';
  image.addEventListener('error', () => {
    if (image.parentElement === node) node.textContent = fallback;
  }, {once: true});
  image.src = src;
  node.replaceChildren(image);
}

// Keep one set of route links and their selected state across both layouts.
function mountSectionTabs(frame,nav,view) {
  const doc = frame.ownerDocument;
  const desktopSlot = nav.parentElement;
  const header = nav.closest('header');
  const mobile = view.matchMedia('(width <= 1024px)');
  const links = [...nav.querySelectorAll('a[data-view]')];
  const original = links.map(link => link.textContent);
  const labels = ['AI 是什么', 'AI 能够做什么', 'AI 社区'];
  const navIcons = [
    '<svg class="dock-nav-icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2.1 4.9-4.9 2.1 2.1-4.9 4.9-2.1Z"/></svg>',
    '<svg class="dock-nav-icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>',
    '<svg class="dock-nav-icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H5l1.5-3A7.5 7.5 0 1 1 20 11.5Z"/></svg>'
  ];
  links.forEach((link, i) => {
    const text = doc.createElement('span');
    text.className = 'dock-nav-label';
    text.textContent = original[i];
    link.innerHTML = navIcons[i];
    link.append(text);
  });
  const homeIcon = doc.createElement('button');
  homeIcon.type = 'button';
  homeIcon.className = 'dock-home-icon';
  homeIcon.setAttribute('aria-label', '展开导航并回到顶部');
  homeIcon.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true" focusable="false"><path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5.5v-6.5h-5V21H4a1 1 0 0 1-1-1v-9.5Z"/></svg>';
  nav.append(homeIcon);
  let gesture;
  let ignoreClick = false;
  function release() {
    gesture = null;
    nav.removeAttribute('data-dragging');
    nav.style.removeProperty('--dock-drag');
  }
  function syncTargets() {
    const collapsed = mobile.matches && doc.body.dataset.dockImmersive === '1';
    if (collapsed) release();
    header.inert = collapsed || frame.hasAttribute('data-collapsed');
    homeIcon.inert = !collapsed;
    for (const link of links) link.inert = collapsed;
  }
  new view.MutationObserver(syncTargets).observe(doc.body, {attributeFilter: ['data-dock-immersive']});
  function arrange() {
    syncTargets();
    release();
    (mobile.matches ? frame : desktopSlot).append(nav);
    links.forEach((link, i) => {
      const labelEl = link.querySelector('.dock-nav-label');
      if (labelEl) labelEl.textContent = mobile.matches ? labels[i] : original[i];
    });
  }
  arrange();
  mobile.addEventListener('change', arrange);
  nav.addEventListener('dragstart', event => { if (mobile.matches) event.preventDefault(); });
  nav.addEventListener('pointerdown', event => {
    if (!mobile.matches || doc.body.dataset.dockImmersive === '1' || !event.isPrimary || event.button !== 0) return;
    ignoreClick = false;
    const rect = nav.getBoundingClientRect();
    const index = links.findIndex(link => link.classList.contains('is-active'));
    gesture = {id:event.pointerId, x:event.clientX, y:event.clientY, left:rect.left+4,
      width:(rect.width-8)/3, index, dragging:false};
  });
  nav.addEventListener('pointermove', event => {
    if (event.pointerId !== gesture?.id) return;
    const dx = event.clientX-gesture.x, dy = event.clientY-gesture.y;
    if (!gesture.dragging) {
      if (Math.abs(dy)>8 && Math.abs(dy)>Math.abs(dx)) { release(); return; }
      if (Math.abs(dx)<8) return;
      gesture.dragging = true;
      nav.setPointerCapture(event.pointerId);
      nav.setAttribute('data-dragging','');
    }
    const pos = Math.max(0, Math.min(2, (event.clientX-gesture.left)/gesture.width-.5));
    nav.style.setProperty('--dock-drag', String(pos));
  });
  nav.addEventListener('pointerup', event => {
    if (event.pointerId !== gesture?.id) return;
    const {dragging, left, width, x, index} = gesture;
    release();
    if (!dragging) return;
    let target = Math.floor((event.clientX-left)/width);
    const dx = event.clientX-x;
    if (target===index && Math.abs(dx)>width*.3) target+=Math.sign(dx);
    target = Math.max(0, Math.min(2,target));
    if (target!==index) links[target].click();
    ignoreClick = true;
  });
  nav.addEventListener('pointercancel', release);
  nav.addEventListener('lostpointercapture', event => {
    if (event.target === nav) release();
  });
  nav.addEventListener('click',event=>{
    if (doc.body.dataset.dockImmersive === '1') {
      event.preventDefault(); event.stopPropagation();
      ignoreClick = false;
      delete doc.body.dataset.dockImmersive;
      if (event.detail === 0) {
        syncTargets();
        (links.find(link => link.classList.contains('is-active')) || links[0])?.focus({preventScroll:true});
      }
      const reduced = view.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
      view.scrollTo?.({top: 0, behavior: reduced ? 'instant' : 'smooth'});
      return;
    }
    if (ignoreClick && event.detail>0) {
      event.preventDefault(); event.stopPropagation(); ignoreClick = false;
    }
  },true);
}

export function mountGlobalDock(host, {onLogin, onSearch} = {}) {
  const doc = host.ownerDocument;
  const view = doc.defaultView;
  const prefix = onSearch ? '' : '/';
  const frame = doc.createElement('div');
  frame.className = 'global-dock-frame';
  frame.innerHTML = `
    <div class="global-dock-height"><div class="global-dock-track">
      <header class="global-header global-dock" id="global-dock">
        <div class="global-primary-navigation">
          <div class="global-brand-slot">
            <a class="brand" href="${prefix}?view=learn" data-route aria-label="觅解 AI 首页">
              <span class="brand-seal">觅</span><span class="brand-copy"><b>觅解 AI</b></span>
            </a>
          </div>
          <nav id="global-nav" class="global-nav" aria-label="主导航">
            <a href="${prefix}?view=learn" data-view="learn" data-route class="nav-item">AI是什么</a>
            <a href="${prefix}?view=works" data-view="works" data-route class="nav-item">AI能做什么</a>
            <a href="${prefix}?view=info" data-view="community" data-route class="nav-item">AI社区</a>
          </nav>
        </div>
        <form id="global-search" role="search">
          <label class="dock-visually-hidden" for="search-scope">搜索范围</label>
          <select id="search-scope" title="搜索范围"></select>
          <svg class="dock-scope-mark" aria-hidden="true" viewBox="0 0 24 24"><path d="M5 7h14M8 12h8M10 17h4"></path></svg>
          <label class="dock-visually-hidden" for="site-search">搜索关键词</label>
          <input id="site-search" type="search" maxlength="200" placeholder="描述你想解决的问题，支持自然语言搜全网案例…">
          <button type="submit" aria-label="搜索" title="搜索"><svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="5.5"></circle><path d="m15 15 4 4"></path></svg><span>搜索</span></button>
        </form>
        <nav class="global-account" aria-label="账户导航">
          <a class="dock-icon-link" data-route data-dock-messages href="${prefix}?view=rooms" aria-label="消息" title="消息">
            <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H5l1.6-3.2A7.5 7.5 0 1 1 20 11.5Z"></path><path d="M9 10h7M9 13h5"></path></svg>
            <span id="message-unread-dot" class="dock-unread" aria-hidden="true"></span>
          </a>
          <a class="dock-icon-link" data-route href="${prefix}?view=community-notifications" aria-label="讨论通知" title="讨论通知">
            <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M18 9a6 6 0 1 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"></path></svg>
            <span id="discussion-unread-count" class="dock-unread" aria-hidden="true"></span>
          </a>
          <button class="dock-theme" type="button" data-action="toggle-site-theme" aria-label="切换天黑模式" aria-pressed="false">
            <svg aria-hidden="true" viewBox="0 0 24 24">
              <path class="dock-moon" d="M20.6 14.5A9.2 9.2 0 0 1 9.5 3.4 9.2 9.2 0 1 0 20.6 14.5Z"></path>
              <g class="dock-sun"><circle cx="12" cy="12" r="4"></circle><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M17.6 6.4L19 5"></path></g>
            </svg>
          </button>
          <a id="identity-button" data-route href="${prefix}?view=profile" aria-label="个人中心" title="个人中心" hidden>
            <span id="identity-avatar" class="dock-avatar" aria-hidden="true"></span><span id="identity-name"></span>
          </a>
          <button class="dock-login" type="button" aria-haspopup="dialog">登录</button>
        </nav>
        <button class="global-dock-toggle global-dock-hide" aria-label="收起顶部导航栏" type="button"
          aria-expanded="true" aria-controls="global-dock" hidden></button>
      </header>
    </div></div>
    <button class="global-dock-toggle global-dock-show" aria-label="展开顶部导航栏" type="button"
      aria-expanded="false" aria-controls="global-dock" hidden></button>`;
  const pick = selector => frame.querySelector(selector);
  const header = pick('#global-dock');
  syncThemeButtons(header);
  pick('[data-action="toggle-site-theme"]').addEventListener('click', toggleSiteTheme);
  const nav = pick('#global-nav');
  mountSectionTabs(frame,nav,view);
  const identity = pick('#identity-button');
  const drawer = mountMobileDrawer(frame, identity, {prefix});
  const login = pick('.dock-login');
  const hide = pick('.global-dock-hide');
  const show = pick('.global-dock-show');
  const scope = pick('#search-scope');
  const search = pick('#site-search');
  const discussionCount = pick('#discussion-unread-count');
  const messageCount = pick('#message-unread-dot');
  let isCollapsible = false;
  let latestSession;
  let sessionRequest = 0;
  let themeKey;

  for (const [value, label] of Object.entries(scopeLabels)) {
    const option = doc.createElement('option');
    option.value = value;
    option.textContent = label;
    scope.append(option);
  }
  scope.value = 'works';
  const syncSearchPlaceholder = (value = scope.value) => {
    search.placeholder = searchPlaceholderForScope(value);
  };
  syncSearchPlaceholder();
  scope.addEventListener('change', () => syncSearchPlaceholder());
  const skip = host.querySelector(':scope > .skip-link');
  if (skip) skip.after(frame);
  else host.prepend(frame);
  const syncDockOffset = () => host.style.setProperty('--global-dock-offset', frame.offsetHeight + 'px');
  syncDockOffset();
  new view.ResizeObserver(syncDockOffset).observe(frame);

  function setCollapsed(collapsed, moveFocus = false) {
    const restoreFocus = !collapsed && show === doc.activeElement;
    frame.toggleAttribute('data-collapsed', collapsed);
    doc.body.toggleAttribute('data-dock-collapsed', collapsed);
    header.inert = collapsed || doc.body.dataset.dockImmersive === '1';
    hide.hidden = !isCollapsible || collapsed;
    show.hidden = !collapsed;
    if (moveFocus || restoreFocus) (collapsed ? show : isCollapsible ? hide : header.querySelector('.brand')).focus({preventScroll: true});
  }

  function updateUser(user) {
    identity.hidden = !user;
    login.hidden = Boolean(user);
    drawer.update(user);
    if (!user) {
      messageCount.textContent = '';
      discussionCount.textContent = '';
      return;
    }
    avatar(pick('#identity-avatar'), user, initial(user), doc);
    pick('#identity-name').textContent = user.name;
    identity.setAttribute('title', '个人中心 · ' + user.name);
    identity.setAttribute('aria-label', '个人中心 · ' + user.name);
  }

  function applyUnread(session) {
    const {user, messageActivity = [], discussionUnread} = session;
    let reads = {};
    let enabled = true;
    if (user) {
      try {
        reads = JSON.parse(view.localStorage.getItem('mijie.readRooms.' + user.id) || '{}') || {};
        enabled = view.localStorage.getItem('mijie.notifications.' + user.id) !== 'off';
      } catch { /* The account remains usable with unavailable local storage. */ }
    }
    const unread = user && enabled && messageActivity.filter(({roomId, latestAt}) => {
      const readAt = Object.hasOwn(reads, roomId) ? Date.parse(reads[roomId]) : 0;
      return Date.parse(latestAt) > (readAt || 0);
    }).length;
    messageCount.textContent = unread ? String(unread) : '';
    discussionCount.textContent = user && enabled && discussionUnread ? String(discussionUnread) : '';
    updateUser(user);
  }

  async function refreshSession() {
    if (doc.hidden) return;
    const sequence = ++sessionRequest;
    try {
      const response = await view.fetch('/api/me/session', {credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(10000)});
      if (!response.ok) return;
      const session = await response.json();
      if (sequence !== sessionRequest) return;
      latestSession = session;
      applyUnread(latestSession);
    } catch { /* Keep navigation available if the session check fails. */ }
  }

  login.addEventListener('click', () => {
    if (onLogin) onLogin();
    else view.location.assign('/?view=profile');
  });
  for (const badge of [messageCount, discussionCount]) {
    new view.MutationObserver(() => {
      const link = badge.parentElement;
      if (badge.textContent) link.setAttribute('aria-description', badge.textContent + ' 条未读');
      else link.removeAttribute('aria-description');
    }).observe(badge, {childList: true});
  }
  hide.addEventListener('click', () => setCollapsed(true, true));
  show.addEventListener('click', () => setCollapsed(false, true));
  pick('#global-search').addEventListener('submit', event => {
    event.preventDefault();
    const q = search.value.trim();
    if (onSearch) onSearch(scope.value, q);
    else view.location.assign('/?' + new URLSearchParams(dockSearchRoute(scope.value, q)));
  });
  if (!onSearch) {
    const scheduleSession = () => {
      if (typeof view.requestIdleCallback === 'function') view.requestIdleCallback(() => void refreshSession(), {timeout: 600});
      else view.setTimeout(() => void refreshSession(), 120);
    };
    if (doc.readyState === 'complete') scheduleSession();
    else view.setTimeout(scheduleSession, 120);
    view.addEventListener('focus', refreshSession);
    doc.addEventListener('visibilitychange', refreshSession);
    view.addEventListener('storage', () => { if (latestSession) applyUnread(latestSession); });
    view.setInterval(refreshSession, 30000);
  }

  return {
    header,
    nav,
    update: updateUser,
    syncSearchPlaceholder,
    setCollapsible(value, reset = false) {
      isCollapsible = value;
      frame.toggleAttribute('data-collapsible', value);
      if (reset || !value) setCollapsed(false);
      else hide.hidden = frame.hasAttribute('data-collapsed');
    },
    setTheme(theme) {
      const key = theme ? [theme.colors.pageBg, theme.colors.primary, theme.colors.muted].join(':') : '';
      if (key === themeKey) return;
      themeKey = key;
      const tokens = theme ? deriveDockTheme(theme.colors.pageBg, theme.colors.primary, theme.colors.muted) : {};
      for (const name of dockVariables) {
        if (Object.hasOwn(tokens, name)) frame.style.setProperty(name, tokens[name]);
        else frame.style.removeProperty(name);
      }
    }
  };
}

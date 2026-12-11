import {deriveDockTheme} from './theme-contrast.js';

const baseRoutes = {
  works: 'works', applications: 'info', news: 'info', community: 'community',
  tasks: 'market', models: 'models', rankings: 'rankings'
};
const scopeLabels = {
  works: '应用案例', applications: '检索资料', news: '资讯', community: '社区帖子',
  tasks: '任务', models: '模型', rankings: '榜单'
};
const dockVariables = Object.keys(deriveDockTheme('#ffffff', '#28543d'));

export function dockSearchRoute(scope, q) {
  const work = /^\s*mj\s*:?\s*(\d{4})\s*\.?\s*(\d{5})\s*$/i.exec(q);
  if (work) return {view: 'work', id: 'MJ:' + work[1] + '.' + work[2]};
  const view = Object.hasOwn(baseRoutes, scope) ? baseRoutes[scope] : 'info';
  return {view, ...(scope === 'applications' ? {mode: 'search'} : {}), ...(q ? {q} : {})};
}

function standaloneIdentity(doc) {
  const button = doc.createElement('button');
  button.type = 'button';
  button.className = 'identity-card dock-identity-trigger';
  button.id = 'identity-button';
  button.setAttribute('aria-haspopup', 'dialog');
  button.setAttribute('aria-controls', 'mobile-account-drawer');
  button.setAttribute('aria-expanded', 'false');
  button.innerHTML = '<span class="avatar" id="identity-avatar"></span><span><b id="identity-name"></b></span>';
  return button;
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

export function mountGlobalDock(host, {brand, identity, messageDot, onSearch} = {}) {
  const doc = host.ownerDocument;
  const view = doc.defaultView;
  const spa = Boolean(identity);
  const prefix = spa ? '' : '/';
  const mobile = view.matchMedia('(width < 900px), (max-width: 1024px) and (max-height: 500px) and (hover: none) and (pointer: coarse)');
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
          <select id="search-scope"></select>
          <label class="dock-visually-hidden" for="site-search">搜索关键词</label>
          <input id="site-search" type="search" placeholder="搜索关键词">
          <button type="submit">搜索</button>
        </form>
        <nav class="global-account" aria-label="账户导航">
          <a class="dock-publish" href="${prefix}?view=publish"${spa ? ' data-action="publish"' : ''}>发布任务</a>
          <a data-creator-account data-route href="${prefix}?view=creator">我的主页</a>
          <a data-route data-view="profile" href="${prefix}?view=profile">个人中心</a>
          <a data-route href="${prefix}?view=my-works">我的作品</a>
          <a data-route href="${prefix}?view=my-helps">我的求助</a>
          <a data-route data-dock-messages href="${prefix}?view=rooms">消息<span data-dock-message-count></span></a>
          <a data-route href="${prefix}?view=community-notifications">讨论通知<span id="discussion-unread-count"></span></a>
          <a id="global-orders" data-route href="${prefix}?view=orders">我的订单</a>
          <div id="global-account-slot"></div>
        </nav>
        <button class="global-dock-account" aria-label="个人中心" type="button" aria-haspopup="dialog"
          aria-expanded="false" aria-controls="mobile-account-drawer"></button>
        <button class="global-dock-toggle global-dock-hide" aria-label="收起顶部导航栏" type="button"
          aria-expanded="true" aria-controls="global-dock" hidden></button>
      </header>
    </div></div>
    <button class="global-dock-toggle global-dock-show" aria-label="展开顶部导航栏" type="button"
      aria-expanded="false" aria-controls="global-dock" hidden></button>
    <dialog id="mobile-account-drawer" class="global-dock-drawer" aria-labelledby="mobile-account-title">
      <header><h2 id="mobile-account-title">个人中心</h2><button type="button" aria-label="关闭个人中心" autofocus>×</button></header>
      ${spa ? '' : '<a class="dock-account-editor" href="/?view=profile&account=edit">登录 / 注册</a>'}
    </dialog>`;
  const pick = selector => frame.querySelector(selector);
  const header = pick('#global-dock');
  const account = pick('.global-account');
  const accountSlot = pick('#global-account-slot');
  const trigger = pick('.global-dock-account');
  const drawer = pick('dialog');
  const editor = pick('.dock-account-editor');
  const identityControl = identity || standaloneIdentity(doc);
  const hide = pick('.global-dock-hide');
  const show = pick('.global-dock-show');
  const scope = pick('#search-scope');
  const search = pick('#site-search');
  const discussionCount = pick('#discussion-unread-count');
  const messageCount = pick('[data-dock-message-count]');
  let isCollapsible = false;
  let currentUser;
  let drawerOpener;
  let latestSession;
  let sessionRequest = 0;
  let themeKey;

  if (brand) {
    brand.href = '?view=learn';
    brand.dataset.route = '';
    pick('.global-brand-slot').replaceChildren(brand);
  }
  accountSlot.append(identityControl);
  if (!spa) drawer.dataset.standaloneAccount = '';
  if (messageDot) pick('[data-dock-messages]').append(messageDot);
  for (const [value, label] of Object.entries(scopeLabels)) {
    const option = doc.createElement('option');
    option.value = value;
    option.textContent = label;
    scope.append(option);
  }
  scope.value = 'works';
  const skip = host.querySelector(':scope > .skip-link');
  if (skip) skip.after(frame);
  else host.prepend(frame);
  if (skip) {
    const syncSkipOffset = () => host.style.setProperty('--global-dock-offset', frame.offsetHeight + 'px');
    syncSkipOffset();
    new view.ResizeObserver(syncSkipOffset).observe(frame);
  }

  function close() {
    if (drawer.open) drawer.close();
  }

  function placeAccount() {
    if (mobile.matches || drawer.open) drawer.append(account);
    else header.insertBefore(account, trigger);
  }

  function syncLayout() {
    close();
    placeAccount();
  }

  function openAccountDrawer(opener) {
    if (drawer.open) return;
    drawerOpener = opener;
    opener.setAttribute('aria-expanded', 'true');
    drawer.showModal();
    placeAccount();
  }

  function setCollapsed(collapsed, moveFocus = false) {
    const restoreFocus = !collapsed && show === doc.activeElement;
    if (collapsed) close();
    frame.toggleAttribute('data-collapsed', collapsed);
    header.inert = collapsed;
    hide.hidden = !isCollapsible || collapsed;
    show.hidden = !collapsed;
    if (moveFocus || restoreFocus) (collapsed ? show : isCollapsible ? hide : header.querySelector('.brand')).focus({preventScroll: true});
  }

  function updateUser(user) {
    currentUser = user;
    pick('[data-creator-account]').hidden = Boolean(user?.isDemo);
    avatar(trigger, user, initial(user), doc);
    if (messageDot) {
      const unreadRooms = messageDot.dataset.unreadCount;
      messageCount.textContent = unreadRooms ? ' (' + unreadRooms + ')' : '';
    }
    const unread = Boolean(discussionCount.textContent || messageCount.textContent || messageDot && !messageDot.classList.contains('is-hidden'));
    trigger.setAttribute('aria-label', unread ? '个人中心，有未读通知' : '个人中心');
    trigger.toggleAttribute('data-unread', unread);
    if (spa) return;
    pick('#identity-name').textContent = user?.name || '登录 / 注册';
    pick('#mobile-account-title').textContent = user ? '账户菜单 · ' + user.name : '个人中心';
    identityControl.setAttribute('aria-label', user ? '账户菜单：' + user.name : '登录或注册');
    editor.textContent = user ? '编辑账户信息' : '登录 / 注册';
    editor.setAttribute('aria-label', user ? '编辑账户信息' : '登录或注册');
    avatar(pick('#identity-avatar'), user, initial(user), doc);
  }

  function applyUnread(session) {
    const {user, messageActivity, discussionUnread} = session;
    let reads = {};
    let enabled = true;
    if (user) {
      try {
        reads = JSON.parse(view.localStorage.getItem('mijie.readRooms.' + user.id) || '{}') || {};
        enabled = view.localStorage.getItem('mijie.notifications.' + user.id) !== 'off';
      } catch { /* The account remains usable with unavailable local storage. */ }
    }
    const unread = enabled && messageActivity.filter(({roomId, latestAt}) => {
      const readAt = Object.hasOwn(reads, roomId) ? Date.parse(reads[roomId]) : 0;
      return Date.parse(latestAt) > (readAt || 0);
    }).length;
    messageCount.textContent = unread ? ' (' + unread + ')' : '';
    discussionCount.textContent = enabled && discussionUnread ? ' (' + discussionUnread + ')' : '';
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

  trigger.addEventListener('click', () => openAccountDrawer(trigger));
  if (!spa) identityControl.addEventListener('click', () => openAccountDrawer(identityControl));
  drawer.addEventListener('close', () => {
    const opener = drawerOpener;
    drawerOpener = null;
    opener?.setAttribute('aria-expanded', 'false');
    placeAccount();
    if (!header.inert && !doc.querySelector('dialog[open]')) {
      const target = opener?.getClientRects().length ? opener : mobile.matches ? trigger : identityControl;
      target.focus({preventScroll: true});
    }
  });
  drawer.addEventListener('click', event => {
    if (event.target.closest('a, #identity-button, [autofocus]')) close();
    else if (event.target === drawer && !event.composedPath().includes(account)) {
      if (event.clientX > drawer.getBoundingClientRect().right) close();
    }
  });
  mobile.addEventListener('change', syncLayout);
  hide.addEventListener('click', () => setCollapsed(true, true));
  show.addEventListener('click', () => setCollapsed(false, true));
  pick('#global-search').addEventListener('submit', event => {
    event.preventDefault();
    const q = search.value.trim();
    if (onSearch) onSearch(scope.value, q);
    else view.location.assign('/?' + new URLSearchParams(dockSearchRoute(scope.value, q)));
  });
  new MutationObserver(() => updateUser(currentUser)).observe(discussionCount, {childList: true});
  if (messageDot) new MutationObserver(() => updateUser(currentUser)).observe(messageDot, {attributes: true, attributeFilter: ['class', 'data-unread-count']});
  syncLayout();
  updateUser(null);
  if (!spa) {
    void refreshSession();
    view.addEventListener('focus', refreshSession);
    doc.addEventListener('visibilitychange', refreshSession);
    view.addEventListener('storage', () => { if (latestSession) applyUnread(latestSession); });
    view.setInterval(refreshSession, 30000);
  }

  return {
    header,
    close,
    update: updateUser,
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

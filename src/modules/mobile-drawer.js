import {h} from './shared-ui.js';

const drawerIcons = {
  profile: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  points: '<circle cx="12" cy="12" r="9"/><path d="m12 7 4 5-4 5-4-5Z"/>',
  works: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  posts: '<path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5H5.5l1.6-3.2A8.5 8.5 0 1 1 21 11.5Z"/>',
  tasks: '<rect x="3" y="7" width="18" height="14" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
  favorites: '<path d="m12 3 2.7 5.4 6 .9-4.3 4.2 1 6L12 16.7l-5.4 2.8 1-6-4.3-4.2 6-.9L12 3Z"/>',
  friends: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  admin: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/>',
  review: '<path d="m9 12 2 2 4-4"/><rect x="3" y="4" width="18" height="16" rx="2"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>',
};

function drawerSvg(name) {
  return `<svg class="mobile-drawer-icon" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${drawerIcons[name] || ''}</svg>`;
}

export function mountMobileDrawer(host, identityButton, {prefix = ''} = {}) {
  const doc = host.ownerDocument;
  const view = doc.defaultView;
  const mobile = view.matchMedia('(width <= 1024px)');
  const root = doc.createElement('div');
  root.className = 'mobile-drawer-root';
  root.setAttribute('aria-hidden', 'true');
  root.innerHTML = `
    <div class="mobile-drawer-backdrop" data-drawer-close></div>
    <aside class="mobile-drawer-panel" role="dialog" aria-modal="true" aria-label="个人导航菜单" tabindex="-1">
      <a class="mobile-drawer-card" data-route href="${prefix}?view=profile">
        <span class="mobile-drawer-avatar" data-drawer-avatar></span>
        <strong class="mobile-drawer-name" data-drawer-name></strong>
        <span class="mobile-drawer-handle" data-drawer-handle></span>
        <span class="mobile-drawer-stats" data-drawer-stats>0 正在关注 · 0 关注者</span>
      </a>
      <nav class="mobile-drawer-nav" aria-label="个人功能">
        <a class="mobile-drawer-item" data-route href="${prefix}?view=profile">${drawerSvg('profile')}<span>个人主页</span></a>
        <a class="mobile-drawer-item" data-drawer-points data-route href="${h(prefix)}?view=profile&amp;section=points">${drawerSvg('points')}<span>积分与兑换</span><small data-drawer-balance></small></a>
        <a class="mobile-drawer-item" data-route href="${prefix}?view=profile&tab=works">${drawerSvg('works')}<span>我的作品</span></a>
        <a class="mobile-drawer-item" data-route href="${prefix}?view=profile&tab=posts">${drawerSvg('posts')}<span>我的帖子</span></a>
        <a class="mobile-drawer-item" data-route href="${prefix}?view=profile&tab=published">${drawerSvg('tasks')}<span>任务与接单</span></a>
        <a class="mobile-drawer-item" data-route href="${prefix}?view=profile&tab=favorites">${drawerSvg('favorites')}<span>我的收藏</span></a>
        <a class="mobile-drawer-item" data-route href="${prefix}?view=friends">${drawerSvg('friends')}<span>好友与关注</span></a>
      </nav>
      <div class="mobile-drawer-divider"></div>
      <div class="mobile-drawer-footer">
        <div class="mobile-drawer-admin" data-drawer-admin hidden></div>
        <a class="mobile-drawer-item mobile-drawer-subitem" data-route href="${prefix}?view=profile&section=settings">${drawerSvg('settings')}<span>账号与设置</span></a>
        <button type="button" class="mobile-drawer-item mobile-drawer-subitem mobile-drawer-logout" data-drawer-logout>${drawerSvg('logout')}<span>退出登录</span></button>
      </div>
    </aside>`;
  host.append(root);

  const panel = root.querySelector('.mobile-drawer-panel');
  const avatarEl = root.querySelector('[data-drawer-avatar]');
  const nameEl = root.querySelector('[data-drawer-name]');
  const handleEl = root.querySelector('[data-drawer-handle]');
  const statsEl = root.querySelector('[data-drawer-stats]');
  const pointsEl = root.querySelector('[data-drawer-points]');
  const balanceEl = root.querySelector('[data-drawer-balance]');
  const adminEl = root.querySelector('[data-drawer-admin]');
  let currentUser = null;
  let openState = false;
  let loadedStatsFor = null;

  function setOpen(next) {
    if (next && (!currentUser || !mobile.matches)) return;
    openState = Boolean(next);
    root.classList.toggle('is-open', openState);
    root.setAttribute('aria-hidden', String(!openState));
    doc.body.toggleAttribute('data-drawer-open', openState);
    if (openState) {
      panel.focus({preventScroll: true});
      const viewerId = currentUser.id;
      if (!currentUser.isDemo) void view.fetch?.('/api/me/points?summary=1', {credentials:'same-origin'})
        .then(r => r.ok ? r.json() : null).then(data => {
          if (Number.isSafeInteger(data?.balance) && currentUser?.id === viewerId)
            balanceEl.textContent = '积分余额 ' + data.balance;
        }).catch(() => {});
      if (currentUser && loadedStatsFor !== currentUser.id) {
        loadedStatsFor = currentUser.id;
        void view.fetch?.('/api/public/creators/' + encodeURIComponent(currentUser.id), {credentials: 'same-origin'})
          .then(r => r.ok ? r.json() : null)
          .then(data => {
            const s = data?.creator?.stats;
            if (!s || !currentUser || loadedStatsFor !== currentUser.id) return;
            statsEl.textContent = `${Math.max(0, Number(s.followingCount) || 0)} 正在关注 · ${Math.max(0, Number(s.followersCount) || 0)} 关注者`;
          }).catch(() => {});
      }
    }
  }

  function update(user) {
    if (user?.id !== currentUser?.id) balanceEl.textContent = '';
    pointsEl.hidden = !user || Boolean(user.isDemo);
    currentUser = user || null;
    if (!user) {
      setOpen(false);
      loadedStatsFor = null;
      return;
    }
    const fallback = [...(user.name?.trim() || '觅')][0];
    const src = user.avatarUrl || (user.hasAvatar ? '/api/avatar/' + encodeURIComponent(user.id) + '?v=' + encodeURIComponent(user.avatarAt || '') : '');
    avatarEl.textContent = fallback;
    if (/^\/api\/avatar\/[a-zA-Z0-9-]{1,64}(?:\?v=[a-zA-Z0-9%._:~-]*)?$/.test(src)) {
      const img = doc.createElement('img');
      img.alt = '';
      img.decoding = 'async';
      img.addEventListener('error', () => { if (img.parentElement === avatarEl) avatarEl.textContent = fallback; }, {once: true});
      img.src = src;
      avatarEl.replaceChildren(img);
    }
    nameEl.textContent = user.name || '用户';
    handleEl.textContent = '@' + (user.handle || user.id || 'user');
    const isAdmin = user.isAdmin === true && !user.isDemo;
    adminEl.hidden = !isAdmin;
    adminEl.innerHTML = isAdmin
      ? (user.canAccessAdminConsole ? `<a class="mobile-drawer-item mobile-drawer-subitem" data-route href="${h(prefix)}?view=admin-console">${drawerSvg('admin')}<span>站长控制台</span></a>` : '') +
        `<a class="mobile-drawer-item mobile-drawer-subitem" data-route href="${h(prefix)}?view=work-admin">${drawerSvg('review')}<span>作品审核</span></a>`
      : '';
  }

  identityButton.addEventListener('click', event => {
    if (!mobile.matches || !currentUser) return;
    event.preventDefault();
    event.stopPropagation();
    setOpen(!openState);
  });

  root.addEventListener('click', event => {
    if (event.target.closest('[data-drawer-close]') || event.target.closest('a[data-route]')) {
      setOpen(false);
      return;
    }
    if (event.target.closest('[data-drawer-logout]')) {
      setOpen(false);
      doc.querySelector('#logout-button')?.click();
    }
  });

  doc.addEventListener('keydown', event => {
    if (openState && event.key === 'Escape') setOpen(false);
  });

  // Left-edge swipe right to open, swipe left to close
  let touch = null;
  doc.addEventListener('touchstart', event => {
    if (!mobile.matches || !currentUser || event.touches.length !== 1) return;
    if (doc.querySelector('dialog[open]')) return;
    const t = event.touches[0];
    if (!openState && t.clientX > 28) return;
    touch = {x: t.clientX, y: t.clientY, mode: openState ? 'close' : 'open'};
  }, {passive: true});

  doc.addEventListener('touchend', event => {
    if (!touch || event.changedTouches.length !== 1) { touch = null; return; }
    const t = event.changedTouches[0];
    const dx = t.clientX - touch.x, dy = t.clientY - touch.y;
    const mode = touch.mode;
    touch = null;
    if (mode === 'open' && dx > 48 && dx > Math.abs(dy) * 1.3) setOpen(true);
    else if (mode === 'close' && dx < -48 && Math.abs(dx) > Math.abs(dy) * 1.3) setOpen(false);
  }, {passive: true});

  mobile.addEventListener('change', () => { if (!mobile.matches) setOpen(false); });

  return {update, setOpen};
}

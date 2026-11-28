import {button} from './shared-ui.js';

export function mountMobileAccount(header, mobile) {
  const doc = header.ownerDocument;
  const account = header.querySelector('.global-account');
  const identity = account.querySelector('#global-account-slot');
  const profile = account.querySelector('[data-view="profile"]');
  const trigger = doc.createElement('button');
  trigger.type = 'button';
  trigger.className = 'mobile-account-trigger';
  trigger.setAttribute('aria-label', '个人中心');
  trigger.setAttribute('aria-haspopup', 'dialog');
  trigger.setAttribute('aria-controls', 'mobile-account-drawer');
  trigger.setAttribute('aria-expanded', 'false');
  doc.body.append(trigger);

  const drawer = doc.createElement('dialog');
  drawer.id = 'mobile-account-drawer';
  drawer.className = 'mobile-account-drawer';
  drawer.setAttribute('aria-labelledby', 'mobile-account-title');
  drawer.innerHTML = `
    <header class="mobile-account-heading">
      <h2 id="mobile-account-title">个人中心</h2>
      <button type="button" data-close-mobile-account aria-label="关闭个人中心" autofocus>×</button>
    </header>
    <div class="mobile-account-actions">
      ${button('发布任务', 'publish', '', 'mobile-account-action')}
      ${button('APP 下载', 'app', '', 'mobile-account-action')}
    </div>`;
  doc.body.append(drawer);
  const actions = drawer.querySelector('.mobile-account-actions');

  let user;
  let avatarKey;

  function update(currentUser) {
    user = currentUser;
    if (!mobile.matches) return;
    drawer.toggleAttribute('data-guest', !user);
    const initials = user ? [...(user.name?.trim() || '我')][0] : '觅';
    const src = user?.hasAvatar
      ? '/api/avatar/' + encodeURIComponent(user.id) + '?v=' + encodeURIComponent(user.avatarAt || '')
      : '';
    const key = src + '|' + initials;
    if (key === avatarKey) return;
    avatarKey = key;
    if (!src) {
      trigger.textContent = initials;
      return;
    }
    const image = doc.createElement('img');
    image.alt = '';
    image.decoding = 'async';
    image.addEventListener('error', () => {
      if (image.parentElement === trigger) trigger.textContent = initials;
    }, {once: true});
    image.src = src;
    trigger.replaceChildren(image);
  }

  function close() {
    if (drawer.open) drawer.close();
    trigger.setAttribute('aria-expanded', 'false');
  }

  function syncLayout() {
    if (mobile.matches) {
      actions.before(identity, account);
      profile.textContent = '个人资料';
      update(user);
    } else {
      close();
      account.append(identity);
      header.append(account);
      profile.textContent = '个人中心';
      trigger.replaceChildren();
      avatarKey = undefined;
    }
  }

  trigger.addEventListener('click', () => {
    if (!mobile.matches || drawer.open) return;
    trigger.focus({preventScroll: true});
    trigger.setAttribute('aria-expanded', 'true');
    drawer.showModal();
  });
  drawer.addEventListener('close', () => {
    trigger.setAttribute('aria-expanded', String(drawer.open));
  });
  drawer.addEventListener('click', event => {
    if (event.target.closest('[data-close-mobile-account], #identity-button, a[data-route], #global-orders, [data-action]')) {
      close();
    } else if (event.target === drawer) {
      const box = drawer.getBoundingClientRect();
      if (event.clientX < box.left || event.clientX > box.right) close();
    }
  }, {capture: true});
  mobile.addEventListener('change', syncLayout);
  syncLayout();
  return {update, close};
}

const topButtonOffset = 400;

// The three top-level portal sections; anything else leaves the header unbranded.
const portalSections = new Set(['learn', 'works', 'community']);

export const mobilePortalQuery = '(max-width: 1024px)';

export function mountMobileHeader(header, mobile) {
  const doc = header.ownerDocument;
  const view = doc.defaultView;
  const reducedMotion = view.matchMedia('(prefers-reduced-motion: reduce)');
  const topButton = doc.createElement('button');
  topButton.type = 'button';
  topButton.className = 'info-back-to-top mobile-back-to-top';
  topButton.setAttribute('aria-label', '回到顶部');
  topButton.innerHTML = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M12 19V5m-7 7 7-7 7 7"/></svg>';
  topButton.hidden = true;
  doc.body.append(topButton);

  const fabPost = doc.createElement('a');
  fabPost.className = 'mobile-fab-post';
  fabPost.setAttribute('data-route', '');
  fabPost.href = '?view=post-edit';
  fabPost.setAttribute('aria-label', '发布帖子');
  fabPost.innerHTML = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true" focusable="false"><path d="M12 5v14M5 12h14"/></svg>';
  fabPost.hidden = true;
  doc.body.append(fabPost);

  let section;
  let listening = false;
  let lastScrollY = Math.max(0, view.scrollY || 0);
  let accumScroll = 0;
  let lastToggleAt = 0;

  function measure() {
    doc.body.style.setProperty('--portal-header-size', header.offsetHeight + 'px');
  }

  function updateTopButton() {
    if (!mobile.matches || !section) {
      if (!topButton.hidden) topButton.hidden = true;
      if (!fabPost.hidden) fabPost.hidden = true;
      return;
    }
    const currentView = doc.body.dataset.view || '';
    const isCommunity = currentView === 'community';
    const isInfo = currentView === 'info';
    const isWorks = section === 'works';
    // learn: neither; works: only back-to-top; info: only [data-info-top]; community: only + FAB
    const showFab = isCommunity;
    const showTop = isWorks && !isInfo && (view.scrollY >= topButtonOffset);
    if (topButton.hidden !== !showTop) topButton.hidden = !showTop;
    if (fabPost.hidden !== !showFab) fabPost.hidden = !showFab;
  }

  function onScroll() {
    updateTopButton();
    if (!mobile.matches) return;
    const rawY = Math.max(0, view.scrollY || 0);
    const maxScroll = Math.max(0, (doc.documentElement?.scrollHeight || 0) - (view.innerHeight || 0));
    const y = maxScroll > 0 ? Math.min(rawY, maxScroll) : rawY;
    const deltaY = y - lastScrollY;
    lastScrollY = y;
    const now = Date.now();

    if (y <= 40) {
      accumScroll = 0;
      if (doc.body.dataset.dockImmersive === '1') {
        delete doc.body.dataset.dockImmersive;
        lastToggleAt = now;
      }
      return;
    }

    if (deltaY === 0) return;
    if ((deltaY > 0 && accumScroll < 0) || (deltaY < 0 && accumScroll > 0)) {
      accumScroll = 0;
    }
    accumScroll += deltaY;

    const immersed = doc.body.dataset.dockImmersive === '1';
    if (!immersed && accumScroll >= 130 && y >= 120 && (now - lastToggleAt) >= 260) {
      doc.body.dataset.dockImmersive = '1';
      accumScroll = 0;
      lastToggleAt = now;
    } else if (immersed && accumScroll <= -90 && (now - lastToggleAt) >= 260) {
      delete doc.body.dataset.dockImmersive;
      accumScroll = 0;
      lastToggleAt = now;
    }
  }

  function sync() {
    measure();
    updateTopButton();
    if (!mobile.matches) delete doc.body.dataset.dockImmersive;
    if (mobile.matches === listening) return;
    listening = mobile.matches;
    if (listening) view.addEventListener('scroll', onScroll, {passive: true});
    else view.removeEventListener('scroll', onScroll);
  }

  topButton.addEventListener('click', () => {
    const main = doc.getElementById('main-content');
    main.tabIndex = -1;
    main.focus({preventScroll: true});
    view.scrollTo({top: 0, behavior: reducedMotion.matches ? 'instant' : 'smooth'});
  });
  mobile.addEventListener('change', sync);
  new ResizeObserver(measure).observe(header);
  if (view.MutationObserver) {
    new view.MutationObserver((mutations) => {
      for (const m of mutations) {
        if (m.attributeName === 'data-view') updateTopButton();
        if (m.attributeName === 'data-dock-immersive' && doc.body.dataset.dockImmersive !== '1') {
          accumScroll = 0;
          lastScrollY = Math.max(0, view.scrollY || 0);
          lastToggleAt = Date.now();
        }
      }
    }).observe(doc.body, { attributes: true, attributeFilter: ['data-view', 'data-dock-immersive'] });
  }

  return {
    setSection(nextSection) {
      const normalized = portalSections.has(nextSection) ? nextSection : null;
      if (normalized === section) {
        updateTopButton();
        return;
      }
      section = normalized;
      header.dataset.portalSection = normalized || '';
      sync();
    },
    resetPosition() {
      delete doc.body.dataset.dockImmersive;
      accumScroll = 0;
      lastScrollY = Math.max(0, view.scrollY || 0);
      lastToggleAt = 0;
      updateTopButton();
    }
  };
}

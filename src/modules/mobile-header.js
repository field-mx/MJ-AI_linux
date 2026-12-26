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
  let scrollFrame = null;

  function resetScroll(cooldown = false) {
    if (scrollFrame !== null) view.cancelAnimationFrame(scrollFrame);
    scrollFrame = null;
    accumScroll = 0;
    lastScrollY = Math.max(0, view.scrollY || 0);
    lastToggleAt = cooldown ? Date.now() : 0;
  }

  function measure() {
    doc.body.style.setProperty('--portal-header-size', header.offsetHeight + 'px');
  }

  const fabMap = {
    works: { href: '?view=work-edit', label: '发布案例' },
    market: { href: '?view=publish', label: '发布任务' },
    community: { href: '?view=post-edit', label: '发布帖子' }
  };

  function updateTopButton() {
    if (!topButton.hidden) topButton.hidden = true;
    if (!mobile.matches || !section) {
      if (!fabPost.hidden) fabPost.hidden = true;
      return;
    }
    const currentView = doc.body.dataset.view || '';
    const fabSpec = Object.hasOwn(fabMap, currentView) ? fabMap[currentView] : null;
    if (fabSpec) {
      if (fabPost.getAttribute('href') !== fabSpec.href) {
        fabPost.href = fabSpec.href;
        fabPost.setAttribute('href', fabSpec.href);
      }
      if (fabPost.getAttribute('aria-label') !== fabSpec.label) fabPost.setAttribute('aria-label', fabSpec.label);
      if (fabPost.hidden) fabPost.hidden = false;
    } else if (!fabPost.hidden) {
      fabPost.hidden = true;
    }
  }

  function onScroll() {
    if (scrollFrame === null) scrollFrame = view.requestAnimationFrame(readScroll);
  }

  function readScroll() {
    scrollFrame = null;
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
    resetScroll();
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
          // Home can expand the Dock with a previous downward frame still queued.
          resetScroll(true);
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
      resetScroll();
      updateTopButton();
    }
  };
}

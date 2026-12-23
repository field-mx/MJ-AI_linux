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
  let lastScrollY = view.scrollY || 0;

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
    const y = view.scrollY || 0;
    const deltaY = y - lastScrollY;
    lastScrollY = y;
    if (y <= 32 || deltaY < -6) delete doc.body.dataset.dockImmersive;
    else if (deltaY > 8 && y > 64 && doc.body.dataset.dockImmersive !== '1') doc.body.dataset.dockImmersive = '1';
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
  if (view.MutationObserver) new view.MutationObserver(updateTopButton).observe(doc.body, { attributes: true, attributeFilter: ['data-view'] });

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
      lastScrollY = view.scrollY || 0;
      updateTopButton();
    }
  };
}

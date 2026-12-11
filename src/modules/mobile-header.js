const topButtonOffset = 400;

// The three top-level portal sections; anything else leaves the header unbranded.
const portalSections = new Set(['learn', 'works', 'community']);

export const mobilePortalQuery = '(max-width: 767px), (max-width: 1024px) and (max-height: 500px) and (hover: none) and (pointer: coarse)';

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

  let section;
  let listening = false;

  function measure() {
    doc.body.style.setProperty('--portal-header-size', header.offsetHeight + 'px');
  }

  function updateTopButton() {
    topButton.hidden = !mobile.matches || !section || view.scrollY < topButtonOffset;
  }

  function sync() {
    measure();
    updateTopButton();
    if (mobile.matches === listening) return;
    listening = mobile.matches;
    if (listening) view.addEventListener('scroll', updateTopButton, {passive: true});
    else view.removeEventListener('scroll', updateTopButton);
  }

  topButton.addEventListener('click', () => {
    const main = doc.getElementById('main-content');
    main.tabIndex = -1;
    main.focus({preventScroll: true});
    view.scrollTo({top: 0, behavior: reducedMotion.matches ? 'instant' : 'smooth'});
  });
  mobile.addEventListener('change', sync);
  new ResizeObserver(measure).observe(header);

  return {
    setSection(nextSection) {
      const normalized = portalSections.has(nextSection) ? nextSection : null;
      if (normalized === section) return;
      section = normalized;
      header.dataset.portalSection = normalized || '';
      sync();
    },
    resetPosition: updateTopButton
  };
}

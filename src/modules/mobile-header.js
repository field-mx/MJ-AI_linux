const topButtonOffset = 400;
const scrollThreshold = 16;

// The three top-level portal sections; anything else leaves the header unbranded.
const portalSections = new Set(['learn', 'works', 'community']);

export const mobilePortalQuery = '(max-width: 767px), (max-width: 1024px) and (max-height: 500px) and (hover: none) and (pointer: coarse)';

export function mountMobileHeader(header, mobile) {
  const doc = header.ownerDocument;
  const view = doc.defaultView;
  const reducedMotion = view.matchMedia('(prefers-reduced-motion: reduce)');
  const nav = header.querySelector('#global-nav');
  const search = header.querySelector('#global-search');
  const topButton = doc.createElement('button');
  topButton.type = 'button';
  topButton.className = 'info-back-to-top mobile-back-to-top';
  topButton.setAttribute('aria-label', '回到顶部');
  topButton.innerHTML = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M12 19V5m-7 7 7-7 7 7"/></svg>';
  topButton.hidden = true;
  doc.body.append(topButton);

  let section;
  let listening = false;
  let frame = null;
  let previousY = 0;
  let travel = 0;
  let headerHeight = 0;
  const position = () => Math.max(0, view.scrollY);

  function setCompact(compact) {
    if (header.hasAttribute('data-compact') === compact) return;
    header.toggleAttribute('data-compact', compact);
    nav.inert = search.inert = compact;
  }

  function reveal() {
    previousY = position();
    travel = 0;
    setCompact(false);
  }

  function measure() {
    headerHeight = header.offsetHeight;
    doc.body.style.setProperty('--portal-header-size', headerHeight + 'px');
  }

  function readScroll() {
    frame = null;
    const y = position();
    topButton.toggleAttribute('hidden', !section || y < topButtonOffset);
    const focused = doc.activeElement;
    const usingControls = (search.contains(focused) && focused.matches('input, select, :focus-visible')) ||
      (nav.contains(focused) && focused.matches(':focus-visible'));
    if (y <= headerHeight + 8 || usingControls) {
      reveal();
      return;
    }

    const delta = y - previousY;
    previousY = y;
    if (delta === 0) return;
    travel = Math.sign(delta) === Math.sign(travel) ? travel + delta : delta;
    if (Math.abs(travel) >= scrollThreshold) {
      setCompact(travel > 0);
      travel = 0;
    }
  }

  function onScroll() {
    if (frame === null) frame = view.requestAnimationFrame(readScroll);
  }

  function sync() {
    if (frame !== null) view.cancelAnimationFrame(frame);
    frame = null;
    measure();
    reveal();
    const enabled = mobile.matches;
    topButton.hidden = !enabled || !section || previousY < topButtonOffset;
    if (enabled === listening) return;
    listening = enabled;
    if (listening) view.addEventListener('scroll', onScroll, {passive: true});
    else view.removeEventListener('scroll', onScroll);
  }

  topButton.addEventListener('click', () => {
    reveal();
    const main = doc.getElementById('main-content');
    main.tabIndex = -1;
    main.focus({preventScroll: true});
    view.scrollTo({top: 0, behavior: reducedMotion.matches ? 'instant' : 'smooth'});
  });
  doc.addEventListener('click', event => {
    if (listening && event.target.closest('[data-info-top]')) reveal();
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
    resetPosition() {
      if (!listening) return;
      reveal();
      topButton.hidden = !section || previousY < topButtonOffset;
    }
  };
}

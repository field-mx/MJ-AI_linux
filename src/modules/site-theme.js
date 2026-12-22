import {playMotion, startMotionTransition} from './motion-primitives.js';

const key = 'mijie.theme';
const normalise = value => value === 'dark' ? 'dark' : 'light';
let pending;

export function getSiteTheme() {
  return normalise(document.documentElement.dataset.theme);
}

export function syncThemeButtons(root = document) {
  const dark = getSiteTheme() === 'dark';
  const label = dark ? '切换白天模式' : '切换天黑模式';
  for (const button of root.querySelectorAll('[data-action="toggle-site-theme"]')) {
    button.setAttribute('aria-pressed', String(dark));
    button.setAttribute('aria-label', label);
    button.title = label;
  }
}

function apply(mode, persist) {
  const root = document.documentElement;
  root.dataset.theme = mode;
  root.style.colorScheme = mode;
  document.querySelector('meta[name="theme-color"]').content = mode === 'dark' ? '#000000' : '#ffffff';
  if (persist) {
    try { localStorage.setItem(key, mode); } catch { /* This tab still switches. */ }
  }
  syncThemeButtons();
  return mode;
}

// During a root snapshot Chromium can retarget a pointer click to <html>.
// Only forward missed clicks inside the actual toggle. Direct button events pass through once.
function forwardThemeClick(event) {
  const button = pending?.button;
  if (event.target !== document.documentElement || !button?.isConnected || !event.isTrusted || !event.detail) return;
  const {left, right, top, bottom} = button.getBoundingClientRect();
  if (event.clientX >= left && event.clientX < right && event.clientY >= top && event.clientY < bottom) {
    button.click();
  }
}

function finish(root, immediate) {
  document.removeEventListener?.('click', forwardThemeClick, true);
  // Commit the instant fallback before restoring colour transitions.
  if (immediate) void root.offsetWidth;
  root.classList?.remove('theme-switching');
  pending = null;
}

export function setSiteTheme(mode, persist = true) {
  const root = document.documentElement;
  const interrupted = pending;
  pending = null;
  interrupted?.animation?.cancel();
  interrupted?.transition?.skipTransition();
  root.classList?.add('theme-switching');
  const theme = apply(normalise(mode), persist);
  finish(root, true);
  return theme;
}

export function toggleSiteTheme(event) {
  const theme = (pending?.theme ?? getSiteTheme()) === 'dark' ? 'light' : 'dark';
  // A second click can precede the first snapshot's update. Its target wins.
  if (pending) return setSiteTheme(theme);

  const root = document.documentElement;
  const rect = event?.detail > 0 && event.currentTarget?.getBoundingClientRect?.();
  const {innerWidth: width, innerHeight: height} = window;
  const x = rect?.width > 0 ? rect.left + rect.width / 2 : NaN;
  const y = rect?.height > 0 ? rect.top + rect.height / 2 : NaN;
  const hasCenter = Number.isFinite(x) && Number.isFinite(y);
  const originX = hasCenter ? x : width - 24;
  const originY = hasCenter ? y : 24;
  const endRadius = Math.hypot(Math.max(originX, width - originX), Math.max(originY, height - originY));
  const at = ' at ' + originX + 'px ' + originY + 'px)';
  const current = pending = {theme, button:event?.currentTarget};
  root.classList?.add('theme-switching');
  current.transition = startMotionTransition(() => {
    if (pending === current) apply(theme, true);
  }, transition => {
    if (pending !== current) return;
    current.animation = playMotion(root, {
      clipPath: ['circle(0px' + at, 'circle(' + endRadius + 'px' + at]
    }, {
      duration: 480,
      easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
      pseudoElement: '::view-transition-new(root)'
    });
    if (!current.animation) transition.skipTransition();
  });
  const done = () => { if (pending === current) finish(root, !current.transition); };
  if (current.transition) {
    document.addEventListener?.('click', forwardThemeClick, true);
    current.transition.finished.then(done, done);
  } else done();
  return theme;
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', event => {
    if (event.key !== key && event.key !== null) return;
    try {
      if (event.storageArea === window.localStorage) setSiteTheme(event.newValue, false);
    } catch { /* Keep this document's selected mode. */ }
  });
  window.addEventListener('pageshow', event => {
    if (!event.persisted) return;
    try { setSiteTheme(localStorage.getItem(key), false); } catch { /* Storage unavailable. */ }
  });
}

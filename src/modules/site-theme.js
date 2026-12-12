const key = 'mijie.theme';
const normalise = value => value === 'dark' ? 'dark' : 'light';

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

function apply(mode) {
  const root = document.documentElement;
  root.dataset.theme = mode;
  root.style.colorScheme = mode;
  document.querySelector('meta[name="theme-color"]').content = mode === 'dark' ? '#000000' : '#ffffff';
  syncThemeButtons();
  return mode;
}

export function setSiteTheme(mode) {
  const theme = normalise(mode);
  try { localStorage.setItem(key, theme); } catch { /* The current page still switches. */ }
  return apply(theme);
}

export function toggleSiteTheme() {
  return setSiteTheme(getSiteTheme() === 'dark' ? 'light' : 'dark');
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', event => {
    if (event.key !== key && event.key !== null) return;
    try {
      if (event.storageArea === window.localStorage) apply(normalise(event.newValue));
    } catch { /* Keep this document's selected mode. */ }
  });
  window.addEventListener('pageshow', event => {
    if (!event.persisted) return;
    try { apply(normalise(localStorage.getItem(key))); } catch { /* Storage unavailable. */ }
  });
}

// Parser-blocking, before the render-blocking sheets in both documents.
(() => {
  let mode = 'light';
  try {
    if (localStorage.getItem('mijie.theme') === 'dark') mode = 'dark';
  } catch { /* Storage may be disabled. */ }
  const root = document.documentElement;
  root.dataset.theme = mode;
  root.style.colorScheme = mode;
  document.querySelector('meta[name="theme-color"]').content = mode === 'dark' ? '#000000' : '#ffffff';
})();

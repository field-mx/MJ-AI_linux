import {h} from './shared-ui.js';

export function mountCardReader({content, background, motion, getCard, close, label, closeLabel = label, variant = '', beforeMeasure}) {
 const dialog = document.createElement('dialog');
 dialog.className = ('community-reader-dialog ' + variant).trim();
 dialog.setAttribute('aria-label', label);
 dialog.innerHTML = `<button class="community-reader-close" type="button" data-community-close autofocus aria-label="关闭${h(closeLabel)}">×</button><div data-community-reader-content aria-busy="true"><p class="community-reader-loading" role="status">正在打开${h(closeLabel)}…</p></div>`;
 dialog.addEventListener('cancel', event => {
  event.preventDefault();
  close();
 });
 // A backdrop click is retargeted to the dialog. A drag across its edge must not close it.
 let backdropPressed = false;
 const onBackdrop = event => {
  if (event.target !== dialog) return false;
  const rect = dialog.getBoundingClientRect();
  return event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom;
 };
 dialog.addEventListener('pointerdown', event => { backdropPressed = onBackdrop(event); });
 dialog.addEventListener('click', event => {
  if (event.target.closest('[data-community-close]') || backdropPressed && onBackdrop(event)) close();
  backdropPressed = false;
 });
 const resize = new AbortController();
 window.addEventListener('resize', () => motion.reposition(), {signal: resize.signal});
 if (background.parentNode === content) content.append(dialog);
 else content.replaceChildren(background, dialog);
 motion.open(dialog, getCard, beforeMeasure);
 return {dialog, resize};
}

export function paintCardReader(reader, html) {
 const focused = reader.contains(document.activeElement) ? document.activeElement : null;
 const scrollTop = reader.scrollTop;
 reader.innerHTML = html;
 reader.parentElement.classList.toggle('is-article-reader', Boolean(reader.querySelector('.article-reader-shell')));
 reader.setAttribute('aria-busy', 'false');
 reader.scrollTop = scrollTop;
 if (focused) {
  const controls = [...reader.querySelectorAll('button, a[href]')];
  const replacement = controls.find(node => (
   focused.dataset.action && node.dataset.action === focused.dataset.action &&
   node.dataset.id === focused.dataset.id && node.dataset.taskId === focused.dataset.taskId
   || focused.hasAttribute('href') && node.getAttribute('href') === focused.getAttribute('href')
  ));
  (replacement || reader.parentElement.querySelector('[data-community-close]')).focus({preventScroll:true});
 }
}

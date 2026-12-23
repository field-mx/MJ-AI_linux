import {prefersReducedMotion} from './motion-primitives.js';

// Static SVG only. Each caller escapes the count or sets it via textContent.
export const likeIcon = '<span class="like-icon" data-reaction-icon aria-hidden="true"><svg class="like-heart" viewBox="0 0 24 24" width="20" height="20"><path d="M12 20.6C9.6 18.8 2.5 13.8 2.5 8.4a5.2 5.2 0 0 1 9.5-3 5.2 5.2 0 0 1 9.5 3c0 5.4-7.1 10.4-9.5 12.2Z"/></svg></span>';

const motions = new WeakMap();
function clearMotion(button) {
  const motion = motions.get(button);
  if (!motion) return;
  clearTimeout(motion.timer);
  button.classList.remove(motion.name);
  motions.delete(button);
}

export function playLike(button, liked) {
  if (prefersReducedMotion() || !globalThis.matchMedia) return;
  const desktop = matchMedia('(min-width: 768px) and (hover: hover) and (pointer: fine)').matches;
  const name = desktop ? (liked ? 'like-burst' : 'like-retract') : (liked ? 'like-ripple' : 'like-release');
  button.classList.add(name);
  const duration = desktop ? (liked ? 440 : 240) : (liked ? 320 : 200);
  motions.set(button, {name, timer:setTimeout(() => clearMotion(button), duration)});
  if (liked && !desktop) {
    try { navigator.vibrate?.(10); } catch { /* Optional tactile feedback. */ }
  }
}

export function paintLike(button, liked, count) {
  const changed = (button.getAttribute('aria-pressed') === 'true') !== liked;
  if (changed) clearMotion(button);
  button.classList.toggle('is-active', liked);
  button.setAttribute('aria-pressed', String(liked));
  button.querySelector('[data-like-count]').textContent = String(count);
}

// The server can correct the count without replaying or truncating the animation.
export async function toggleLike(button, event, save) {
  if (button.disabled) return;
  const liked = button.getAttribute('aria-pressed') === 'true';
  const count = Number(button.querySelector('[data-like-count]').textContent);
  const next = !liked, estimate = Math.max(0, count + (next ? 1 : -1));
  button.disabled = true;
  try {
    paintLike(button, next, estimate);
    if (event.isTrusted) playLike(button, next);
    const result = await save(next);
    const confirmed = {liked:Boolean(result.liked), likeCount:result.likeCount ?? estimate};
    paintLike(button, confirmed.liked, confirmed.likeCount);
    return confirmed;
  } catch (error) {
    paintLike(button, liked, count);
    throw error;
  } finally {
    button.disabled = false;
  }
}

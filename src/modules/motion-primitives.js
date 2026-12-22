export const prefersReducedMotion = () =>
  Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

export function playMotion(target, frames, options, reduced = prefersReducedMotion()) {
  if (reduced || !target?.animate) return null;
  try {
    const animation = target.animate(frames, options);
    // Cancelling an animation rejects finished, including when its pseudo-element goes away.
    animation.finished?.catch(() => {});
    return animation;
  } catch {
    return null;
  }
}

// A skipped snapshot still runs its update callback. Always commit at most once.
export function startMotionTransition(update, onReady) {
  let applied = false;
  const commit = () => {
    if (applied) return;
    applied = true;
    return update();
  };
  if (document.startViewTransition && !prefersReducedMotion()) {
    try {
      const transition = document.startViewTransition(commit);
      transition.ready.then(() => onReady(transition), () => {}).catch(() => transition.skipTransition());
      transition.updateCallbackDone?.catch(() => {});
      transition.finished.then(commit, commit);
      return transition;
    } catch { /* Use the same update without a snapshot. */ }
  }
  commit();
  return null;
}

let observer;
const pending = new WeakSet();
// Content stays visible even if observation is unavailable. Dispose on early unmount.
export function revealOnce(node) {
  if (prefersReducedMotion() || !globalThis.IntersectionObserver) return () => {};
  observer ??= new IntersectionObserver(entries => {
    for (const {target, isIntersecting} of entries) {
      if (!isIntersecting || !pending.delete(target)) continue;
      observer.unobserve(target);
      target.classList.add('motion-enter');
    }
  });
  pending.add(node);
  observer.observe(node);
  return () => { if (pending.delete(node)) observer.unobserve(node); };
}

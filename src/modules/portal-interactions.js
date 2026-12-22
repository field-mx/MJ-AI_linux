import {playMotion, prefersReducedMotion} from './motion-primitives.js';

let activeAnimation;
export async function runContentTransition(update, {root, animate = true, direction = 0, reducedMotion = prefersReducedMotion()} = {}) {
  const previous = activeAnimation;
  activeAnimation = null;
  try { previous?.cancel(); } catch { /* Decoration must never block the next page. */ }
  update();
  if (!animate || reducedMotion) return;
  const frames = direction
    ? [{transform:'translateX(clamp(-64px, ' + direction * 9 + 'vw, 64px))', opacity:.92}, {transform:'translateX(0)', opacity:1}]
    : [{opacity:.82}, {opacity:1}];
  const animation = playMotion(root, frames, {duration:direction ? 240 : 140, easing:'cubic-bezier(.22, 1, .36, 1)'}, reducedMotion);
  if (!animation) return;
  activeAnimation = animation;
  const clear = () => { if (activeAnimation === animation) activeAnimation = null; };
  // Keep the real DOM interactive. Readiness never waits for visual completion.
  animation.finished.then(clear, clear);
}
export function openPortalDialog({trigger,title,content}){
 const d=document.createElement('dialog'),heading=document.createElement('h2'),close=document.createElement('button');heading.textContent=title;close.textContent='关闭';close.type='button';d.className='portal-dialog';d.append(heading,close,content);document.body.append(d);close.addEventListener('click',()=>d.close());d.addEventListener('close',()=>{d.remove();trigger?.focus();},{once:true});d.showModal();close.focus();return {close:()=>d.close()};
}

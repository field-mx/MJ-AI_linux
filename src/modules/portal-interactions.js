let activeAnimation=null;
export async function runContentTransition(update,{root,animate=true,reducedMotion=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches??true}={}){
 const previous=activeAnimation;activeAnimation=null;
 try{previous?.cancel();}catch{/* Decoration must never block the next page. */}
 update();
 if(!animate||reducedMotion||typeof root?.animate!=='function')return;
 try{
  const animation=root.animate([{opacity:.72},{opacity:1}],{duration:160,easing:'ease-out'});
  activeAnimation=animation;
  const clear=()=>{if(activeAnimation===animation)activeAnimation=null;};
  // Keep the real DOM interactive; readiness never waits for visual completion.
  Promise.resolve(animation.finished).then(clear,clear);
 }catch{/* The rendered page remains usable if the animation API fails. */}
}
export function openPortalDialog({trigger,title,content}){
 const d=document.createElement('dialog'),heading=document.createElement('h2'),close=document.createElement('button');heading.textContent=title;close.textContent='关闭';close.type='button';d.className='portal-dialog';d.append(heading,close,content);document.body.append(d);close.addEventListener('click',()=>d.close());d.addEventListener('close',()=>{d.remove();trigger?.focus();},{once:true});d.showModal();close.focus();return {close:()=>d.close()};
}

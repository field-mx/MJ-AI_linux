let activeTransition=null;
export async function runContentTransition(update,{animate=true,reducedMotion=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches??true}={}){
 const previous=activeTransition;activeTransition=null;
 try{previous?.skipTransition?.();}catch{/* Motion must never block a newer update. */}
 let updated=false;const once=()=>{if(!updated){updated=true;update();}};
 if(!animate||reducedMotion||!globalThis.document?.startViewTransition){once();return;}
 let transition;
 try{transition=document.startViewTransition(once);activeTransition=transition;await transition.finished;}catch{once();}
 finally{if(activeTransition===transition)activeTransition=null;}
}
export function openPortalDialog({trigger,title,content}){
 const d=document.createElement('dialog'),heading=document.createElement('h2'),close=document.createElement('button');heading.textContent=title;close.textContent='关闭';close.type='button';d.className='portal-dialog';d.append(heading,close,content);document.body.append(d);close.addEventListener('click',()=>d.close());d.addEventListener('close',()=>{d.remove();trigger?.focus();},{once:true});d.showModal();close.focus();return {close:()=>d.close()};
}

export async function runContentTransition(update,{reducedMotion=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches??true}={}){
 let updated=false;const once=()=>{if(!updated){updated=true;update();}};
 if(reducedMotion||!globalThis.document?.startViewTransition){once();return;}
 try{const t=document.startViewTransition(once);await t.finished;}catch{once();}
}
export function openPortalDialog({trigger,title,content}){
 const d=document.createElement('dialog'),heading=document.createElement('h2'),close=document.createElement('button');heading.textContent=title;close.textContent='关闭';close.type='button';d.className='portal-dialog';d.append(heading,close,content);document.body.append(d);close.addEventListener('click',()=>d.close());d.addEventListener('close',()=>{d.remove();trigger?.focus();},{once:true});d.showModal();close.focus();return {close:()=>d.close()};
}

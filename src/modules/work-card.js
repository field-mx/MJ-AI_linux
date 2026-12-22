// A mode change is local to one mounted work. The author and discussion stay outside the card.
export function mountWorkCard(root,{introUrl,trialUrl,prepare,leave,onChange,signal}){
 const card=root.querySelector('[data-work-card]');
 const intro=card.querySelector('[data-work-intro]');
 const trial=card.querySelector('[data-work-trial]');
 const back=root.querySelector('.work-back-link');
 let revision=0;
 // Each history entry owns its restoration mode. Never jump to the other panel's old page offset.
 const restoration=history.scrollRestoration;
 history.scrollRestoration='manual';
 signal?.addEventListener('abort',()=>{history.scrollRestoration=restoration;},{once:true});
 const editing=()=>Boolean(root.closest('[data-wt-editing]'));
 const active=()=>root.dataset.workMode==='try';

 function show(trying){
  intro.hidden=trying;
  trial.hidden=!trying;
  root.dataset.workMode=trying?'try':'intro';
  back.toggleAttribute('data-work-back-intro',trying);
  back.href=trying?introUrl:'/?view=works';
  back.title=trying?'返回案例介绍':'返回 AI 应用案例';
  back.setAttribute('aria-label',back.title);
  onChange?.(trying);
 }
 show(active());

 async function switchMode(trying,{fromHistory=false,replace=false,focus=false}={}){
  const ticket=++revision;
  card.removeAttribute('aria-busy');
  if(active()===trying)return;
  if(trying&&prepare){
   card.setAttribute('aria-busy','true');
   const ready=await prepare();
   if(signal?.aborted||ticket!==revision||!root.isConnected)return;
   card.removeAttribute('aria-busy');
   if(!ready||editing()){
    if(fromHistory)history.replaceState(history.state,'',introUrl);
    return;
   }
   ready();
  }
  if(!trying)leave?.();
  if(trying)for(const video of intro.querySelectorAll('video'))video.pause();
  show(trying);
  if(!fromHistory){
   const url=trying?trialUrl:introUrl;
   const state={...history.state,workCardFrom:trying?introUrl:null,scrollY:window.scrollY};
   history[replace?'replaceState':'pushState'](state,'',url);
  }
  if(focus)(trying?trial:intro).focus({preventScroll:true});
 }

 root.addEventListener('click',event=>{
  if(event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
  const target=event.target;
  const returning=active()&&back.contains(target);
  if(!returning){
   if(active()||!card.contains(target)||!intro.querySelector('[data-work-try]'))return;
   if(!target.closest('[data-work-try]')&&(
    target.closest('a,button,input,textarea,select,video,canvas,summary,label,[contenteditable],pre,[data-action]')||
    !window.getSelection()?.isCollapsed))return;
  }
  if(editing()&&!target.closest('a'))return;
  // Keep the SPA's generic router from tearing down this document or its editor.
  event.preventDefault();
  event.stopPropagation();
  if(editing()||card.hasAttribute('aria-busy'))return;
  if(returning&&history.state?.workCardFrom===introUrl)history.back();
  else void switchMode(!returning,{replace:returning,focus:true});
 },{signal});
 return switchMode;
}

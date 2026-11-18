import {mountLearnExperience} from './learn-experience-controls.js';
import {learnSection} from './learn-experience-data.js';

export function mountLearnJourney(root,route,c,{restore=false}={}){
 const journey=root.querySelector('[data-learn-journey]');if(!journey)return()=>{};
 const eraNav=journey.querySelector('.learn-era-nav');
 const mobileLayout=matchMedia('(max-width: 767px) and (orientation: portrait)');
 function placeEraNav(){
  if(mobileLayout.matches){
   eraNav.classList.add('is-bottom-dock');
   document.body.append(eraNav);
  }else{
   eraNav.classList.remove('is-bottom-dock');
   journey.prepend(eraNav);
  }
 }
 placeEraNav();
 mobileLayout.addEventListener('change',placeEraNav);
 const chapters=[...journey.querySelectorAll('[data-learn-chapter]')],links=[...eraNav.querySelectorAll('[data-learn-era]')],updates=new Map();
 let active=learnSection(route),observer=null,resizeFrame=null,alive=true,metrics='',line=120;
 const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
 const refresh=()=>{const record=updates.get(active);if(!document.hidden&&record&&Date.now()-record.last>=60000){record.last=Date.now();void record.update();}};
 function select(section){
  active=section;eraNav.style.setProperty('--learn-era-index',String(chapters.findIndex(node=>node.dataset.learnChapter===section)));
  for(const link of links){const selected=link.dataset.learnEra===section;link.classList.toggle('is-active',selected);if(selected)link.setAttribute('aria-current','location');else link.removeAttribute('aria-current');}
  const next=new URL(location.href);if(next.searchParams.get('section')!==section){next.searchParams.set('section',section);history.replaceState({...history.state,scrollY:window.scrollY},'',next);}
  c.route={...c.route,section};refresh();
 }
 function observePosition(){if(!alive)return;const chapter=chapters.filter(node=>node.getBoundingClientRect().top<=line+1).at(-1)||chapters[0];if(chapter&&chapter.dataset.learnChapter!==active)select(chapter.dataset.learnChapter);}
 function measure(){
  const header=document.querySelector('.global-header'),height=Math.round(header?.getBoundingClientRect().height||0),key=height+':'+innerHeight+':'+mobileLayout.matches;if(metrics===key)return;metrics=key;
  journey.style.setProperty('--learn-header-height',height+'px');line=Math.min(innerHeight-1,mobileLayout.matches?32:height+32);
  observer?.disconnect();observer=new IntersectionObserver(observePosition,{rootMargin:`-${line}px 0px -${Math.max(0,innerHeight-line-1)}px 0px`,threshold:0});
  for(const chapter of chapters)observer.observe(chapter);
 }
 // One existing-data refresh clock for the page; offscreen chapters do not poll.
 const stops=chapters.map(chapter=>{const section=chapter.dataset.learnChapter,data=c.learnJourneySnapshots[section],local={...c,learnExperienceSnapshot:data,learnDialogTitleId:'learn-dialog-title-'+section};return mountLearnExperience(chapter,{...route,section},local,{verticalJourney:true,canUpdate:()=>active===section,subscribe:update=>{updates.set(section,{update,last:data.failed.length?0:Date.now()});return()=>updates.delete(section);}});});
 const scrollToChapter=(section,behavior)=>{const chapter=chapters.find(node=>node.dataset.learnChapter===section);if(chapter)window.scrollTo({top:Math.max(0,window.scrollY+chapter.getBoundingClientRect().top-line+8),behavior});};
 measure();if(!restore&&active!=='past')scrollToChapter(active,'instant');
 select(active);if(restore)observePosition();
 const click=event=>{const link=event.target.closest('[data-learn-era]');if(!link||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;event.preventDefault();scrollToChapter(link.dataset.learnEra,reduced()?'instant':'smooth');};
 const resize=()=>{if(resizeFrame!==null)return;resizeFrame=requestAnimationFrame(()=>{resizeFrame=null;if(alive){measure();observePosition();}});};
 const headerObserver=new ResizeObserver(resize),header=document.querySelector('.global-header');if(header)headerObserver.observe(header);
 const timer=setInterval(refresh,60000);eraNav.addEventListener('click',click);window.addEventListener('resize',resize);
 return()=>{alive=false;clearInterval(timer);observer?.disconnect();headerObserver.disconnect();if(resizeFrame!==null)cancelAnimationFrame(resizeFrame);eraNav.removeEventListener('click',click);mobileLayout.removeEventListener('change',placeEraNav);if(eraNav.parentElement===document.body)eraNav.remove();window.removeEventListener('resize',resize);for(const stop of stops)stop();};
}

import {mountLearnExperience} from './learn-experience-controls.js';
import {learnSection} from './learn-experience-data.js';

export function mountLearnJourney(root,route,c,{restore=false}={}){
 const journey=root.querySelector('[data-learn-journey]');if(!journey)return()=>{};
 const chapters=[...journey.querySelectorAll('[data-learn-chapter]')],updates=new Map();
 let active=learnSection(route),observer=null,resizeFrame=null,alive=true,metrics='',line=120;
 const refresh=()=>{const record=updates.get(active);if(!document.hidden&&record&&Date.now()-record.last>=60000){record.last=Date.now();void record.update();}};
 function select(section){
  active=section;
  const next=new URL(location.href);if(next.searchParams.get('section')!==section){next.searchParams.set('section',section);history.replaceState({...history.state,scrollY:window.scrollY},'',next);}
  c.route={...c.route,section};refresh();
 }
 function observePosition(){if(!alive)return;const chapter=chapters.filter(node=>node.getBoundingClientRect().top<=line+1).at(-1)||chapters[0];if(chapter&&chapter.dataset.learnChapter!==active)select(chapter.dataset.learnChapter);}
 function measure(){
  const header=document.querySelector('.global-header'),height=Math.round(header?.getBoundingClientRect().height||0);
  const key=height+':'+innerHeight;if(metrics===key)return;metrics=key;
  journey.style.setProperty('--learn-header-height',height+'px');line=Math.min(innerHeight-1,height+24);
  observer?.disconnect();observer=new IntersectionObserver(observePosition,{rootMargin:`-${line}px 0px -${Math.max(0,innerHeight-line-1)}px 0px`,threshold:0});
  for(const chapter of chapters)observer.observe(chapter);
 }
 // One existing-data refresh clock for the page; offscreen chapters do not poll.
 const stops=chapters.map(chapter=>{const section=chapter.dataset.learnChapter,data=c.learnJourneySnapshots[section],local={...c,learnExperienceSnapshot:data,learnDialogTitleId:'learn-dialog-title-'+section};return mountLearnExperience(chapter,{...route,section},local,{verticalJourney:true,canUpdate:()=>active===section,subscribe:update=>{updates.set(section,{update,last:data.failed.length?0:Date.now()});return()=>updates.delete(section);}});});
 measure();
 if(!restore&&active!=='past'){
  const chapter=chapters.find(node=>node.dataset.learnChapter===active);
  if(chapter)window.scrollTo({top:Math.max(0,window.scrollY+chapter.getBoundingClientRect().top-line+8),behavior:'instant'});
 }
 select(active);if(restore)observePosition();
 const resize=()=>{if(resizeFrame!==null)return;resizeFrame=requestAnimationFrame(()=>{resizeFrame=null;if(alive){measure();observePosition();}});};
 const headerObserver=new ResizeObserver(resize),header=document.querySelector('.global-header');if(header)headerObserver.observe(header);
 const timer=setInterval(refresh,60000);window.addEventListener('resize',resize);
 return()=>{alive=false;clearInterval(timer);observer?.disconnect();headerObserver.disconnect();if(resizeFrame!==null)cancelAnimationFrame(resizeFrame);window.removeEventListener('resize',resize);for(const stop of stops)stop();};
}

import {loadLearnJourney,learnSection} from '../modules/learn-experience-data.js';
import {renderLearnExperience} from './learn-experience.js';
import {h} from '../modules/shared-ui.js';
import {routeUrl} from '../modules/router.js';
export async function renderLearn(route,c){
 const snapshots=await loadLearnJourney(route,c.get),sections=[['past','过去'],['present','现在'],['future','将来']],active=learnSection(route);
 c.learnJourneySnapshots=snapshots;c.learnExperienceSnapshot=snapshots[active];
 return `<div class="learn-journey" data-learn-journey style="--learn-era-index:${sections.findIndex(([id])=>id===active)}"><nav class="learn-era-nav" aria-label="AI是什么阅读位置"><span class="learn-era-slider" aria-hidden="true"></span>${sections.map(([id,label])=>`<a data-learn-era="${id}" href="${h(routeUrl({...route,view:'learn',section:id}))}" class="${id===active?'is-active':''}"${id===active?' aria-current="location"':''}>${label}</a>`).join('')}</nav><div class="learn-journey-content">${sections.map(([section,label])=>`<section class="learn-journey-chapter" id="learn-${section}" data-learn-chapter="${section}" aria-label="${h(label)}">${renderLearnExperience(snapshots[section],{...route,section},{...c,learnDialogTitleId:'learn-dialog-title-'+section})}</section>`).join('')}</div></div>`;
}

import {loadLearnJourney,learnSection,learnChapters} from '../modules/learn-experience-data.js';
import {renderLearnExperience} from './learn-experience.js';
import {h} from '../modules/shared-ui.js';
export async function renderLearn(route,c){
 const snapshots=await loadLearnJourney(route,c.get),active=learnSection(route);
 c.learnJourneySnapshots=snapshots;c.learnExperienceSnapshot=snapshots[active];
 return `<div class="learn-journey" data-learn-journey><div class="learn-journey-content">${learnChapters.map(([section,label])=>`<section class="learn-journey-chapter" id="learn-${section}" data-learn-chapter="${section}" aria-label="${h(label)}">${renderLearnExperience(snapshots[section],{...route,section},{...c,learnDialogTitleId:'learn-dialog-title-'+section})}</section>`).join('')}</div></div>`;
}

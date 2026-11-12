import {loadLearnExperience} from '../modules/learn-experience-data.js';
import {renderLearnExperience} from './learn-experience.js';
export async function renderLearn(route,c){
 const data=await loadLearnExperience(route,c.get);c.learnExperienceSnapshot=data;
 return renderLearnExperience(data,route,c);
}
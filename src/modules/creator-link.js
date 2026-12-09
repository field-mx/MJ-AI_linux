import {h} from './shared-ui.js';
import {routeUrl} from './router.js';
import {communityAvatar} from './community-avatar.js';
import {renderSchoolBadge} from './school-badge.js';
export function creatorIdentity(person,{avatar=true,linkable=true,className='',schoolBadge=false}={}){
 if(!person)return '';
 const name=String(person.name||person.displayName||'用户'),id=person.creatorId||person.id;
 const image=avatar?communityAvatar({...person,id:id||'',name}):'';
 const badge=avatar&&schoolBadge?renderSchoolBadge(person,{size:'sm',overlay:true}):'';
 const content=(badge?'<span class="creator-avatar-with-badge">'+image+badge+'</span>':image)+'<span>'+h(name)+'</span>';
 if(!linkable||!id||person.creatorAvailable===false||person.isBot===true||person.isDemo===true)return '<span class="creator-identity '+h(className)+'">'+content+'</span>';
 return '<a data-route href="'+h(routeUrl({view:'creator',id}))+'" class="creator-link '+h(className)+'">'+content+'</a>';
}

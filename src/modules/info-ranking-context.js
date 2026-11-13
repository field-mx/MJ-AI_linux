import {infoFeedReturnContext} from './info-feed-data.js';
import {applicationSearchReturn} from './application-search-context.js';
const views=new Set(['rankings','models','model','compare']);
export const infoRankingEntry=(route={})=>({view:'rankings',...infoFeedReturnContext(route)});
export function infoRankingReturnRoute(route={}){
 return views.has(route.view)&&route.returnTo==='info-feed'?applicationSearchReturn(route):null;
}
export function carryInfoRankingContext(target,current={}){
 const back=infoRankingReturnRoute(current);
 if(back&&target.view==='info'&&Object.keys(target).every(key=>key==='view'))return back;
 if(!views.has(target.view)||target.returnTo)return target;
 const origin=current.view==='info'&&current.mode!=='search'?current:back;
 return origin?{...target,...infoFeedReturnContext(origin)}:target;
}

export const COMMUNITY_EDITORIAL_ID='mijie-community-editorial';
export const COMMUNITY_BOT_ID='mijie-community-bot';
export const communityPlatformRole=actor=>{
 if(actor?.id===COMMUNITY_EDITORIAL_ID&&actor.communityPlatformRole==='editorial')return 'editorial';
 if(actor?.id===COMMUNITY_BOT_ID&&actor.communityPlatformRole==='bot')return 'bot';
 return null;
};
export const reservedCommunityPostId=id=>/^(?:editorial-|mijie-daily-)/.test(id);

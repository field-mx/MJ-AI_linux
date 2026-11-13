import {createHash} from 'node:crypto';
import {publicCommunityPost} from './community.mjs';

const ids=/^[a-zA-Z0-9_-]{1,80}$/;
const invalid=(message='讨论资料暂时无法读取，请稍后重试。',status=503)=>Object.assign(new Error(message),{status});
const missing=()=>invalid('帖子或回复不存在或未公开。',404);
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
export const communityReplyNameValid=name=>typeof name==='string'&&name.trim().length>0&&name.length<=80;
export function communityReplyRows(store){
 if(!object(store))throw invalid();const values=store.communityReplies;
 if(values===undefined)return[];
 if(!Array.isArray(values)||values.some(x=>!object(x)))throw invalid();
 const seen=new Set();for(const row of values){if(typeof row.id==='string'&&seen.has(row.id))throw invalid();seen.add(row.id);}return values;
}
export function communityReplyDateValid(value){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value)||!Number.isFinite(Date.parse(value)))return false;
 const [y,m,d]=value.slice(0,10).split('-').map(Number),date=new Date(0);date.setUTCFullYear(y,m-1,d);date.setUTCHours(0,0,0,0);return date.toISOString().slice(0,10)===value.slice(0,10);
}
function publicAuthor(store,authorId){
 if(!Array.isArray(store.users))throw invalid();
 const matches=store.users.filter(x=>object(x)&&x.id===authorId),author=matches.length===1?matches[0]:null;
 return author&&typeof author.id==='string'&&ids.test(author.id)&&!author.disabledAt&&!author.isDemo&&communityReplyNameValid(author.name)?{id:author.id,name:author.name}:null;
}
function visibleRows(store,postId){
 return communityReplyRows(store).filter(row=>row.postId===postId&&row.status==='published'&&!row.moderationHidden).flatMap(row=>{
  const author=publicAuthor(store,row.authorId);if(!author)return[];
  if(typeof row.id!=='string'||!ids.test(row.id)||typeof row.postId!=='string'||!ids.test(row.postId)||typeof row.body!=='string'||!row.body.trim()||row.body.length>5000||!Number.isSafeInteger(row.version)||row.version<1||!communityReplyDateValid(row.publishedAt)||!communityReplyDateValid(row.updatedAt)||row.replyToId!==null&&row.replyToId!==undefined&&(typeof row.replyToId!=='string'||!ids.test(row.replyToId)||row.replyToId===row.id))throw invalid();
  return [{row,author}];
 });
}
function reference(replyToId,visible){
 if(!replyToId)return null;const target=visible.find(x=>x.row.id===replyToId);
 return {id:replyToId,available:!!target,author:target?{...target.author}:null};
}
function projection(entry,visible){const {row,author}=entry;return {id:row.id,postId:row.postId,body:row.body,author:{...author},replyTo:reference(row.replyToId,visible),publishedAt:row.publishedAt,updatedAt:row.updatedAt,version:row.version};}
export function publicCommunityReply(store,postId,replyId){
 if(typeof postId!=='string'||!ids.test(postId)||typeof replyId!=='string'||!ids.test(replyId))throw missing();
 const parent=publicCommunityPost(store,postId).item,visible=visibleRows(store,postId),entry=visible.find(x=>x.row.id===replyId);if(!entry)throw missing();
 return {item:projection(entry,visible),parent};
}
export function publicCommunityReplyReference(store,postId,replyToId){
 if(!replyToId)return null;
 try{publicCommunityPost(store,postId);}catch(error){if(error.status===404)return {id:replyToId,available:false,author:null};throw error;}
 return reference(replyToId,visibleRows(store,postId));
}
export function discussionPage(query={},defaultSize=30){
 if(!object(query))throw invalid('讨论分页条件无效。',400);
 const number=(value,fallback,max)=>{if(value===undefined||value==='')return fallback;if(typeof value!=='string'&&typeof value!=='number'||!/^\d+$/.test(String(value)))throw invalid('讨论分页条件无效。',400);const n=Number(value);if(!Number.isSafeInteger(n)||n<1||n>max)throw invalid('讨论分页条件无效。',400);return n;};
 return {page:number(query.page,1,10000),pageSize:number(query.limit,defaultSize,40)};
}
export function publicCommunityDiscussion(store,postId,query={}){
 const item=publicCommunityPost(store,postId).item,visible=visibleRows(store,postId).sort((a,b)=>Date.parse(a.row.publishedAt)-Date.parse(b.row.publishedAt)||(a.row.id<b.row.id?-1:a.row.id>b.row.id?1:0));
 let {page,pageSize}=discussionPage(query);const selectedReplyId=query.replyId===undefined||query.replyId===''?null:query.replyId;
 if(selectedReplyId!==null&&(typeof selectedReplyId!=='string'||!ids.test(selectedReplyId)))throw invalid('回复定位标识无效。',400);
 const selectedIndex=selectedReplyId?visible.findIndex(x=>x.row.id===selectedReplyId):-1;
 if(selectedIndex>=0&&(query.page===undefined||query.page===''))page=Math.floor(selectedIndex/pageSize)+1;
 const replies={items:visible.slice((page-1)*pageSize,page*pageSize).map(entry=>projection(entry,visible)),total:visible.length,page,pageSize,selectedReplyId,selectedReplyMissing:!!selectedReplyId&&selectedIndex<0};
 const data={item,replies};return {...data,revision:createHash('sha256').update(JSON.stringify(data)).digest('hex')};
}

const fail=(text,status=400)=>Object.assign(Error(text),{status});
export function createNotifications({store,readUsers,resolveTarget}){
 const member=user=>{const u=readUsers().find(u=>u.id===user?.id);if(!u?.email||u.isDemo||u.disabledAt)throw fail('需要正常正式账号',403);return u;};
 function list(user,{page=1}={}){user=member(user);if(!Number.isSafeInteger(page)||page<1)throw fail('通知分页无效');const rows=[];
  for(const n of store.list('notification').filter(n=>n.userId===user.id)){const comment=store.comment(n.commentId);if(!comment||comment.status!=='visible')continue;let target;try{target=resolveTarget(n.contentId);}catch{}if(!target)continue;const identity=store.resolve(n.contentId),view={news:'article',case:'case',post:'post'}[identity?.entityKind];if(!view)continue;rows.push({id:n.id,type:'reply',createdAt:n.createdAt,read:n.read,commentId:n.commentId,target:{view,id:target.id,title:target.displayTitle||target.title||'公开内容'}});}
  rows.sort((a,b)=>b.createdAt.localeCompare(a.createdAt));return {items:rows.slice((page-1)*20,page*20),total:rows.length,unreadTotal:rows.filter(n=>!n.read).length,page,pageSize:20};
 }
 function mark(user,ids){user=member(user);if(!Array.isArray(ids)||ids.length>50||ids.some(id=>typeof id!=='string'))throw fail('通知标识无效');return store.tx(()=>{for(const id of ids){const row=store.get('notification',id);if(!row||row.userId!==user.id)throw fail('无权操作此通知',403);store.put('notification',id,{...row,read:true});}return {ok:true};});}
 return {list,mark};
}

import {resolvePublicReference} from '../domain/public-references.mjs';
import {articleInteractionStatus} from '../domain/article-interactions.mjs';
import {isActiveCreator} from '../domain/creator-profile.mjs';

function publicArticleAuthorId(content,articleId,readStore){
 if(articleInteractionStatus(content,articleId)!==200)return null;
 const id=content?.news.find(row=>row.id===articleId)?.authorUser?.id;
 if(typeof id!=='string'||!(/^[a-zA-Z0-9_-]{1,80}$/).test(id))return null;
 try{
  const users=readStore().users.filter(user=>user.id===id);
  const [user]=users;
  if(users.length!==1||!isActiveCreator(user)||user.private===true||user.visibility&&user.visibility!=='public')return null;
  return id;
 }catch{return null;}
}
export async function handlePublicReferences(req,res,url,c){
 if(url.pathname!=='/api/public/references')return false;
 const headers={'cache-control':'no-store','x-content-type-options':'nosniff'};
 const send=(status,body,extra={})=>{c.sendJson(res,status,body,{...headers,...extra});return true;};
 if(req.method!=='GET')return send(405,{error:'仅支持核对公开资料。'},{allow:'GET'});
 try{
  const query=url.searchParams,kind=query.get('kind'),id=query.get('id');
  const include=query.getAll('include'),author=include.length===1&&include[0]==='author'&&kind==='article';
  if([...query.keys()].some(k=>!['kind','id','include'].includes(k))||query.getAll('kind').length!==1||query.getAll('id').length!==1||(include.length&&!author))throw Object.assign(Error('公开资料引用格式无效。'),{status:400});
  if(!author)return send(200,{item:resolvePublicReference({kind,id},c)});
  let content;
  const item=resolvePublicReference({kind,id},{...c,readContent:()=>content??=c.readContent()});
  return send(200,{item,authorId:publicArticleAuthorId(content,item.id,c.readStore)});
 }catch(error){const status=[400,404].includes(error.status)?error.status:503;return send(status,{error:status===503?'公开资料暂时无法核对，请稍后重试。':error.message});}
}

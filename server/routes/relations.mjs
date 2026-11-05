import {relatedContent,relationOptions} from '../domain/content-relations.mjs';
export async function handleRelations(req,res,url,c){
 if(url.pathname==='/api/public/related'&&req.method==='GET'){const data=relatedContent({content:c.readContent(),store:c.readStore(),publications:c.publications,contentId:url.searchParams.get('contentId'),taskId:url.searchParams.get('taskId'),direction:url.searchParams.get('direction')});c.sendJson(res,200,data,{'cache-control':'no-store'});return true;}
 return false;
}

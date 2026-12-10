import {mkdirSync,writeFileSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {emptyContent} from '../server/storage/content-store.mjs';
const root=resolve(import.meta.dirname,'..');
const businessPath=process.env.DATA_PATH?resolve(process.env.DATA_PATH):join(root,'data/store.json');
const contentPath=process.env.CONTENT_DATA_PATH?resolve(process.env.CONTENT_DATA_PATH):join(dirname(businessPath),'content-store.json');
const business={users:[],sellers:[],demands:[],rooms:[],messages:[],orders:[],portfolios:[],follows:[],workStars:[],
 articleLikes:[],articleBookmarks:[],articleBookmarkRemovals:[],articleComments:[],articleCommentLikes:[]};
for(const [path,data]of [[businessPath,business],[contentPath,emptyContent()]]){
 mkdirSync(dirname(path),{recursive:true});
 try{writeFileSync(path,JSON.stringify(data,null,2)+'\n',{flag:'wx',mode:0o600});console.log('Created: '+path);}
 catch(error){if(error.code!=='EEXIST')throw error;console.log('Preserved existing file: '+path);}
}

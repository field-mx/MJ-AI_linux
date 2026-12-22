import {publicWorkDetail} from '../domain/works.mjs';
import {decodePathParam} from '../security/http-guard.mjs';
import {h} from '../../src/modules/shared-ui.js';
import {workExternalEmbed,workLegacyMedia,workLocalSandbox,workUploadedDemo} from '../../src/modules/work-public-media.js';

export function handleWorkEmbed(req,res,url,readStore){
 const match=/^\/api\/public\/works\/([^/]+)\/embed\/(tryout|media)$/.exec(url.pathname);
 if(!match)return false;
 if(req.method!=='GET'&&req.method!=='HEAD')throw Object.assign(new Error('仅支持读取作品演示'),{status:405});
 const {work}=publicWorkDetail(readStore(),decodePathParam(match[1],'作品编号无效'));
 const isTryout=match[2]==='tryout';
 if(isTryout&&!work.hostedEligible)throw Object.assign(new Error('此作品未获 10 个平台体验名额之一'),{status:403});
 const media=workLegacyMedia(work);
 const target=isTryout
  ?work.canTryOnPlatform&&!workLocalSandbox(work)&&workExternalEmbed(work)
  :!workUploadedDemo(work)&&(media?.kind==='video'||media?.kind==='image')&&media.url;
 if(!target)throw Object.assign(new Error('作品演示不存在'),{status:404});
 const origin=new URL(target).origin;
 const content=isTryout
  ?'<iframe title="外部应用试用" src="'+h(target)+'" sandbox="allow-scripts allow-forms" referrerpolicy="no-referrer"></iframe>'
  :media.kind==='video'
   ?'<video controls muted playsinline preload="metadata" src="'+h(target)+'" aria-label="作品演示视频"></video>'
   :'<img src="'+h(target)+'" alt="作品演示动图">';
 const source=isTryout?'frame-src ':media.kind==='video'?'media-src ':'img-src ';
 res.writeHead(200,{
  'content-type':'text/html; charset=utf-8',
  'content-security-policy':"sandbox allow-scripts allow-forms; default-src 'none'; "+source+origin+"; style-src 'unsafe-inline'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'",
  'x-content-type-options':'nosniff',
  'x-frame-options':'SAMEORIGIN',
  'referrer-policy':'no-referrer',
  'cache-control':'private, no-store'
 });
 res.end(req.method==='HEAD'?undefined:'<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>作品演示</title>'+
  '<style>html,body{margin:0;height:100%;background:#182b25}iframe,video,img{display:block;width:100%;height:100%;border:0;object-fit:contain}</style>'+content+'</html>');
 return true;
}

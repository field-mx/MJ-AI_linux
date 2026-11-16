import {createHash} from 'node:crypto';
import {readdirSync,readFileSync} from 'node:fs';
import {join,relative,extname} from 'node:path';
export function createFrontendManifest(root,version){
 const files=[];
 function visit(dir){for(const entry of readdirSync(dir,{withFileTypes:true})){const path=join(dir,entry.name);if(entry.isDirectory())visit(path);else if(entry.isFile()&&['.js','.css','.html'].includes(extname(path)))files.push(path);}}
 visit(root);files.sort();
 const hash=createHash('sha256').update(version);
 for(const path of files)hash.update(relative(root,path).replaceAll('\\','/')).update('\0').update(readFileSync(path)).update('\0');
 const buildId=version+'-'+hash.digest('hex').slice(0,12),imports={};
 for(const path of files.filter(path=>extname(path)==='.js')){const url='/'+relative(root,path).replaceAll('\\','/');imports[url]=url+'?v='+buildId;}
 return {version,buildId,imports};
}
export function stampFrontendHtml(html,manifest){
 const stamped=html.replace(/\?v=[^\s"'<>]+/g,'?v='+manifest.buildId);
 const map='<script type="importmap">'+JSON.stringify({imports:manifest.imports}).replaceAll('<','\\u003c')+'</script>\n';
 const moduleScript=/<script\b[^>]*type=["']module["'][^>]*>/;
 if(!moduleScript.test(stamped))throw Error('Frontend entry module is missing');
 return stamped.replace(moduleScript,match=>map+match);
}
export function stampFrontendModule(code,buildId){
 const stamp=specifier=>{
  if(!/^\.\.?\/.+\.js(?:[?#].*)?$/.test(specifier))return specifier;
  const [beforeHash,hash]=specifier.split('#',2),index=beforeHash.indexOf('?');
  const path=index<0?beforeHash:beforeHash.slice(0,index),query=new URLSearchParams(index<0?'':beforeHash.slice(index+1));
  query.set('v',buildId);return path+'?'+query.toString()+(hash?'#'+hash:'');
 };
 // Static declarations in this native-ESM project begin at a line/statement boundary.
 // Preserve external imports; fingerprint local dependencies for older module browsers too.
 return code
  .replace(/(^|[;\r\n])([ \t]*(?:import|export)\b[^;'"`]*?\bfrom\s*)(['"])([^'"\r\n]+)\3/g,(all,boundary,prefix,quote,specifier)=>boundary+prefix+quote+stamp(specifier)+quote)
  .replace(/(^|[;\r\n])([ \t]*import\s*)(['"])([^'"\r\n]+)\3/g,(all,boundary,prefix,quote,specifier)=>boundary+prefix+quote+stamp(specifier)+quote)
  .replace(/(\bimport\s*\(\s*)(['"])([^'"\r\n]+)\2/g,(all,prefix,quote,specifier)=>prefix+quote+stamp(specifier)+quote);
}

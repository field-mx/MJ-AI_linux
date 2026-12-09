export const workCount=value=>Math.max(0,Math.trunc(Number(value)||0));

export function workHttps(value){
 if(typeof value!=='string')return '';
 try{
  const url=new URL(value);
  return url.protocol==='https:'&&!url.username&&!url.password&&/^(?:\[[a-f\d:.]+\]|[a-z\d.-]+)$/i.test(url.hostname)?url.href:'';
 }catch{return '';}
}

const localWorkMedia=/^\/api\/public\/works\/media\/[a-f0-9-]{36}$/;
const localCoverMedia=/^\/api\/public\/community\/media\/[a-zA-Z0-9_-]+$/;
const localSandboxId=/^work_[a-f0-9-]{36}$/;
const demoKinds={'video/mp4':'video','video/webm':'video','image/webp':'image','image/gif':'image'};

export function workImageUrl(value){
 return localWorkMedia.test(value||'')||localCoverMedia.test(value||'')?value:workHttps(value);
}

export function workCoverImages(work){
 return (Array.isArray(work.coverImages)?work.coverImages:[]).flatMap(image=>{
  const url=workImageUrl(image?.url);
  return url?[{url,alt:image.alt}]:[];
 });
}

export function workUploadedDemo(work){
 const {url,mimeType} = work.demoVideo||{};
 const kind=Object.hasOwn(demoKinds,mimeType)?demoKinds[mimeType]:'';
 return kind&&localWorkMedia.test(url||'')?{kind,url}:null;
}

export function workLegacyMedia(work){
 const url=workHttps(work.videoUrl);
 if(!url)return null;
 const path=new URL(url).pathname.toLowerCase();
 const kind=/\.(mp4|webm)$/.test(path)?'video':/\.(gif|webp)$/.test(path)?'image':'link';
 return {kind,url};
}

export function workLocalSandbox(work){
 if(work.runtimeStatus!=='static_sandbox'||!localSandboxId.test(work.id||''))return '';
 const path='/sandbox/works/'+work.id+'/index.html';
 return work.sandboxUrl===path?path:'';
}

export function workExternalEmbed(work){
 return (work.runtimeStatus==='top10_hosted'&&workHttps(work.sandboxUrl))||
  (work.allowDemoEmbed===true&&workHttps(work.demoUrl))||'';
}

export function workEmbedPath(work,kind){
 return '/api/public/works/'+encodeURIComponent(work.workCode||work.id)+'/embed/'+kind;
}

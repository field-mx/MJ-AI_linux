import {createHash,randomUUID} from 'node:crypto';
import {existsSync,mkdirSync,readFileSync,writeFileSync,renameSync} from 'node:fs';
import {join} from 'node:path';
import {extractArticleFromHtml} from './article-extract.mjs';
const MAX_IMAGE=8*1024*1024,MAX_HTML=4*1024*1024;
const decode=s=>s.replace(/&(?:amp|quot|apos|lt|gt|#(\d+)|#x([a-f0-9]+));/gi,(m,n,x)=>n||x?String.fromCodePoint(Math.min(0x10ffff,parseInt(n||x,x?16:10))):({'&amp;':'&','&quot;':'"','&apos;':"'",'&lt;':'<','&gt;':'>'}[m.toLowerCase()]||m));
function attributes(tag){const a={};for(const m of tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g))a[m[1].toLowerCase()]=decode(m[2]??m[3]??m[4]);return a;}
function approvedUrl(value,base,hosts){try{const u=new URL(value,base);if(u.protocol==='https:'&&!u.username&&!u.password&&(!u.port||u.port==='443')&&hosts?.includes(u.hostname))return u.href;}catch{}return null;}
export function extractArticleImages(html,articleUrl,source){
 const clean=html.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi,''),candidates=[];
 // Prefer article-specific metadata, then images within the article body. A site logo is not a story cover.
 for(const m of clean.matchAll(/<meta\b[^>]*>/gi)){const a=attributes(m[0]);if(/^(og:image(?::secure_url)?|twitter:image(?::src)?)$/i.test(a.property||a.name||''))candidates.push(a.content);}
 const article=clean.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i)?.[1]||clean.match(/<div\s+class=["']article["'][^>]*>([\s\S]*?)(?:<div\s+class=["']content_right|$)/i)?.[1]||clean;
 for(const m of article.matchAll(/<img\b[^>]*>/gi)){const a=attributes(m[0]);if(/avatar|logo|qrcode|qr-code/i.test((a.class||'')+' '+(a.alt||'')))continue;if(Number(a.width)>0&&Number(a.width)<240||Number(a.height)>0&&Number(a.height)<120)continue;candidates.push(a['data-original'],a['data-src'],a.src);}
 return [...new Set(candidates.filter(Boolean).map(v=>approvedUrl(v,articleUrl,source.imageHosts)).filter(u=>u&&!/logo|avatar|qrcode|qr-code|qbitai_icon|\/api\/og\?/i.test(u)))].slice(0,8);
}
export function imageInfo(b){
 let width,height,ext;
 if(b.length>=24&&b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))&&b.toString('ascii',12,16)==='IHDR'){width=b.readUInt32BE(16);height=b.readUInt32BE(20);ext='png';}
 else if(b.length>12&&b[0]===255&&b[1]===216&&b[2]===255){let i=2;while(i+4<b.length){if(b[i++]!==255)continue;const marker=b[i++];if(marker===217||marker===218)break;if(marker===0||marker===216||marker>=208&&marker<=215)continue;const size=b.readUInt16BE(i);if(size<2||i+size>b.length)break;if([192,193,194,195,197,198,199,201,202,203,205,206,207].includes(marker)&&size>=7){height=b.readUInt16BE(i+3);width=b.readUInt16BE(i+5);ext='jpg';break;}i+=size;}}
 else if(b.length>=30&&b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP'){
  const format=b.toString('ascii',12,16);if(format==='VP8X'){width=b.readUIntLE(24,3)+1;height=b.readUIntLE(27,3)+1;ext='webp';}else if(format==='VP8 '&&b[23]===157&&b[24]===1&&b[25]===42){width=b.readUInt16LE(26)&16383;height=b.readUInt16LE(28)&16383;ext='webp';}else if(format==='VP8L'&&b[20]===47){const bits=b.readUInt32LE(21);width=(bits&16383)+1;height=((bits>>>14)&16383)+1;ext='webp';}
 }
 if(!ext||width<240||height<120||width>20000||height>20000||width*height>80000000)throw Error('Unsupported or unsuitable article image');return{width,height,ext};
}
async function fetchBytes(url,{fetchImpl,signal,maxBytes,accept,referer}){
 const response=await fetchImpl(url,{redirect:'manual',signal:AbortSignal.any([signal,AbortSignal.timeout(8000)]),headers:{accept,...(referer?{referer}:{}),'user-agent':'MijieAI-Content/1.2 (article image cache)'}});
 if(!response.ok||response.status>=300)throw Error('Article media HTTP '+response.status);
 if(Number(response.headers.get('content-length'))>maxBytes){await response.body?.cancel();throw Error('Article media too large');}
 const chunks=[];let size=0;for await(const chunk of response.body){size+=chunk.byteLength;if(size>maxBytes)throw Error('Article media too large');chunks.push(chunk);}return Buffer.concat(chunks);
}
export function createSourceImageCollector({sources,cacheDir,fetchImpl=fetch,now=Date.now,maxArticles=12}){
 const byId=new Map(sources.filter(s=>s.imageHosts?.length&&s.enabled!==false&&s.permissionStatus==='approved').map(s=>[s.id,s]));
 return async function collect(news){
  const results=[...news],queue=news.map((n,index)=>({n,index})).filter(({n})=>{
   if(!byId.has(n.sourceId)||n.published===false)return false;
   const image=n.sourceImage;if(image&&(image.articleUrl!==n.canonicalUrl||image.originalTitle!==(n.originalTitle||n.displayTitle)))return true;
   if(n.imageFetch?.originalTitle&&n.imageFetch.originalTitle!==(n.originalTitle||n.displayTitle))return true;
   if(image?.articleUrl===n.canonicalUrl&&image.originalTitle===(n.originalTitle||n.displayTitle)&&/^\/api\/public\/news-media\/[a-f0-9]{64}\.(png|jpg|webp)$/.test(image.src||'')){
    const file=join(cacheDir,image.src.split('/').at(-1));if(existsSync(file)&&createHash('sha256').update(readFileSync(file)).digest('hex')===image.sha256)return false;return true;
   }
   return !n.imageFetch?.checkedAt||now()-Date.parse(n.imageFetch.checkedAt)>6*3600000;
  }).sort((a,b)=>String(b.n.publishedAt||'').localeCompare(a.n.publishedAt||'')).slice(0,maxArticles);
  if(!queue.length)return results;mkdirSync(cacheDir,{recursive:true});const signal=AbortSignal.timeout(35000);
  await Promise.all(Array.from({length:Math.min(queue.length,4)},async()=>{while(queue.length&&!signal.aborted){const {n,index}=queue.shift(),source=byId.get(n.sourceId),at=new Date(now()).toISOString();
   try{
    const articleUrl=approvedUrl(n.canonicalUrl,n.canonicalUrl,source.articleHosts);if(!articleUrl||!source.articlePaths.some(p=>new URL(articleUrl).pathname.startsWith(p)))throw Error('Article URL rejected');
    const html=(await fetchBytes(articleUrl,{fetchImpl,signal,maxBytes:MAX_HTML,accept:'text/html'})).toString('utf8');
    const parsed=extractArticleFromHtml(html);
    const extracted=parsed.rawSnippet?parsed:null;
    let image=null;
    for(const originalImageUrl of extractArticleImages(html,articleUrl,source).slice(0,4)){
     try{const bytes=await fetchBytes(originalImageUrl,{fetchImpl,signal,maxBytes:MAX_IMAGE,accept:'image/png,image/jpeg,image/webp',referer:articleUrl}),info=imageInfo(bytes),sha256=createHash('sha256').update(bytes).digest('hex'),file=sha256+'.'+info.ext,path=join(cacheDir,file);
      if(!existsSync(path)){const tmp=path+'.'+randomUUID()+'.tmp';writeFileSync(tmp,bytes);renameSync(tmp,path);}
      image={src:'/api/public/news-media/'+file,kind:'source_image',articleUrl,originalTitle:n.originalTitle||n.displayTitle,originalImageUrl,width:info.width,height:info.height,sha256,fetchedAt:at,credit:source.name,rightsStatus:'unverified'};break;
     }catch{if(signal.aborted)break;}
    }
    const updated={...n,imageFetch:{checkedAt:at,originalTitle:n.originalTitle||n.displayTitle,status:image?'ready':'unavailable'},...(extracted?{extracted}:{})};delete updated.sourceImage;results[index]={...updated,...(image?{sourceImage:image}:{})};
   }catch{const updated={...n,imageFetch:{checkedAt:at,originalTitle:n.originalTitle||n.displayTitle,status:'unavailable'}};delete updated.sourceImage;results[index]=updated;}
  }}));return results;
 };
}

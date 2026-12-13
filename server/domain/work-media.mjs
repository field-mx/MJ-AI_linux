import {createHash,randomUUID} from 'node:crypto';
import {existsSync,lstatSync,mkdirSync,mkdtempSync,readFileSync,renameSync,rmSync,writeFileSync} from 'node:fs';
import {dirname,extname,join,resolve,sep} from 'node:path';
import {crc32,inflateRawSync} from 'node:zlib';
import {invalid} from './task-category.mjs';

const MiB=1024*1024;
export const MAX_WORK_PACKAGE_BYTES=50*MiB;
const MAX_UNCOMPRESSED_BYTES=100*MiB;
const MAX_ZIP_ENTRIES=200;
const LOCAL_FILE=0x04034b50, CENTRAL_FILE=0x02014b50, CENTRAL_END=0x06054b50, DATA_DESCRIPTOR=0x08074b50;
const utf8=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true});
const mediaTypes={
 'image/png':{extension:'png',limit:5,magic:bytes=>bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))},
 'image/jpeg':{extension:'jpg',limit:5,magic:bytes=>bytes.subarray(0,3).equals(Buffer.from([255,216,255]))},
 'image/webp':{extension:'webp',limit:8,magic:bytes=>bytes.length>=16&&bytes.toString('latin1',0,4)==='RIFF'&&bytes.toString('latin1',8,12)==='WEBP'&&['VP8 ','VP8L','VP8X'].includes(bytes.toString('latin1',12,16))},
 'image/gif':{extension:'gif',limit:8,magic:bytes=>['GIF87a','GIF89a'].includes(bytes.toString('latin1',0,6))},
 'video/mp4':{extension:'mp4',limit:20,magic:bytes=>bytes.length>=16&&bytes.toString('latin1',4,8)==='ftyp'&&bytes.readUInt32BE(0)>=16&&bytes.readUInt32BE(0)<=bytes.length},
 'video/webm':{extension:'webm',limit:20,magic:bytes=>bytes.length>=4&&bytes.readUInt32BE(0)===0x1a45dfa3}
};
const sandboxTypes={
 '.html':'text/html; charset=utf-8','.htm':'text/html; charset=utf-8','.css':'text/css; charset=utf-8',
 '.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.json':'application/json',
 '.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp',
 '.gif':'image/gif','.woff':'font/woff','.woff2':'font/woff2','.txt':'text/plain; charset=utf-8'
};
const serverExtensions=new Set([
 '.py','.pyc','.sh','.bash','.bat','.cmd','.ps1','.exe','.dll','.so','.dylib','.php','.rb','.pl','.cgi','.jar','.war','.class','.wasm','.com','.msi'
]);
const nodeEntries=new Set(['server.js','server.mjs','server.cjs']);
const pythonManifests=new Set(['requirements.txt','pyproject.toml']);
const serverNames=new Set([...nodeEntries,...pythonManifests,'dockerfile','procfile']);
const reservedWindowsName=/^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i;
const uuidPattern=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const workIdPattern=/^work_[a-f0-9-]{36}$/;
const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');
const badZip=()=>invalid('ZIP 损坏，或使用了不支持的格式');

export function safeUploadName(value){
 if(typeof value!=='string'||!value||value.length>1000)throw invalid('需要有效的文件名');
 let name;
 try{name=decodeURIComponent(value);}catch{throw invalid('文件名编码无效');}
 if(!name.trim()||name.length>180||/[\\/:*?"<>|\u0000-\u001f\u007f]/u.test(name))throw invalid('文件名格式无效');
 return name;
}

export function workMediaUploadSpec(headers){
 const mimeType=String(headers['content-type']||'').split(';')[0].trim().toLowerCase();
 const type=Object.hasOwn(mediaTypes,mimeType)?mediaTypes[mimeType]:null;
 const kinds=mimeType==='image/webp'?['cover','demo']:
  ['image/png','image/jpeg'].includes(mimeType)?['cover']:['demo'];
 const kind=headers['x-media-kind']??kinds[0];
 if(!type||!kinds.includes(kind))throw invalid('请选择支持的效果图、视频或动图格式');
 const fileName=safeUploadName(headers['x-file-name']);
 const extension=extname(fileName).toLowerCase();
 if(extension!=='.'+type.extension&&!(mimeType==='image/jpeg'&&extension==='.jpeg'))throw invalid('文件扩展名与媒体格式不匹配');
 return {kind,mimeType,type,maxBytes:(kind==='cover'?5:type.limit)*MiB};
}

export function buildWorkMedia(bytes,ownerId,{kind,mimeType,type}){
 if(!type.magic(bytes))throw invalid('文件内容与媒体格式不匹配');
 const id=randomUUID();
 return {id,ownerId,kind,mimeType,byteSize:bytes.length,sha256:sha256(bytes),createdAt:new Date().toISOString()};
}

export function workMediaUrl(id){
 return '/api/public/works/media/'+id;
}

export function workMediaPath(directory,record){
 const type=Object.hasOwn(mediaTypes,record.mimeType)?mediaTypes[record.mimeType]:null;
 if(!uuidPattern.test(record.id)||!type)throw invalid('作品媒体不存在',404);
 return join(directory,record.id+'.'+type.extension);
}

export function workPackagePath(directory,id){
 if(!uuidPattern.test(id))throw invalid('作品压缩包不存在',404);
 return join(directory,'pkg_'+id+'.zip');
}

export function workFileStat(file,expectedSize){
 try{
  const stat=lstatSync(file);
  if(stat.isFile()&&(expectedSize===undefined||stat.size===expectedSize))return stat;
 }catch(error){
  if(error.code!=='ENOENT'&&error.code!=='ENOTDIR')throw error;
 }
 throw invalid('作品文件不存在',404);
}

export function safeWorkPath(raw){
 const parts=raw.split('/');
 if(raw.length>1024||parts.some(part=>!part||part.length>240||part==='.'||part==='..'||
  /[\\:*?"<>|\u0000-\u001f\u007f]|[. ]$/u.test(part)||reservedWindowsName.test(part))){
  throw invalid('压缩包或作品文件路径无效');
 }
 return parts;
}

function readZipName(bytes){
 try{return utf8.decode(bytes);}catch{throw invalid('ZIP 文件路径需使用 UTF-8 编码');}
}

function endRecord(bytes){
 const min=Math.max(0,bytes.length-65557);
 for(let offset=bytes.length-22;offset>=min;offset--){
  if(bytes.readUInt32LE(offset)===CENTRAL_END&&offset+22+bytes.readUInt16LE(offset+20)===bytes.length)return offset;
 }
 throw badZip();
}

function validateExtra(bytes,start,end){
 for(let cursor=start;cursor<end;){
  if(cursor+4>end)throw badZip();
  const field=bytes.readUInt16LE(cursor);
  const length=bytes.readUInt16LE(cursor+2);
  if(field===0x0001||field===0x9901||field===0x7075)throw badZip();
  cursor+=4+length;
  if(cursor>end)throw badZip();
 }
}

function validateCentralEntry(bytes,cursor,end){
 if(cursor+46>end||bytes.readUInt32LE(cursor)!==CENTRAL_FILE)throw badZip();
 const flags=bytes.readUInt16LE(cursor+8);
 const method=bytes.readUInt16LE(cursor+10);
 const crc=bytes.readUInt32LE(cursor+16);
 const compressedSize=bytes.readUInt32LE(cursor+20);
 const size=bytes.readUInt32LE(cursor+24);
 const nameLength=bytes.readUInt16LE(cursor+28);
 const extraLength=bytes.readUInt16LE(cursor+30);
 const entryEnd=cursor+46+nameLength+extraLength+bytes.readUInt16LE(cursor+32);
 const mode=(bytes.readUInt32LE(cursor+38)>>>16)&0xf000;
 if(!nameLength||entryEnd>end||bytes.readUInt16LE(cursor+34)!==0||flags&~0x080e||
  ![0,8].includes(method)||![0,0x4000,0x8000].includes(mode))throw badZip();
 const nameStart=cursor+46;
 validateExtra(bytes,nameStart+nameLength,nameStart+nameLength+extraLength);
 const nameBytes=bytes.subarray(nameStart,nameStart+nameLength);
 const name=readZipName(nameBytes);
 const directory=name.endsWith('/');
 const parts=safeWorkPath(directory?name.slice(0,-1):name);
 if((directory&&size!==0)||(mode===0x4000&&!directory)||(mode===0x8000&&directory))throw badZip();
 return {entryEnd,flags,method,crc,compressedSize,size,nameBytes,directory,parts,localOffset:bytes.readUInt32LE(cursor+42)};
}

function readLocalEntry(bytes,entry,end){
 const {localOffset:offset,flags,method,crc,compressedSize,size,nameBytes}=entry;
 if(offset+30>end||bytes.readUInt32LE(offset)!==LOCAL_FILE||
  bytes.readUInt16LE(offset+6)!==flags||bytes.readUInt16LE(offset+8)!==method)throw badZip();
 const nameLength=bytes.readUInt16LE(offset+26);
 const extraEnd=offset+30+nameLength+bytes.readUInt16LE(offset+28);
 const dataEnd=extraEnd+compressedSize;
 if(dataEnd>end||!bytes.subarray(offset+30,offset+30+nameLength).equals(nameBytes))throw badZip();
 validateExtra(bytes,offset+30+nameLength,extraEnd);
 const localValues=[bytes.readUInt32LE(offset+14),bytes.readUInt32LE(offset+18),bytes.readUInt32LE(offset+22)];
 const centralValues=[crc,compressedSize,size];
 if(flags&8){
  if(localValues.some((value,index)=>value&&value!==centralValues[index]))throw badZip();
  const length=end-dataEnd;
  if(length!==12&&(length!==16||bytes.readUInt32LE(dataEnd)!==DATA_DESCRIPTOR))throw badZip();
  const start=end-12;
  if(centralValues.some((value,index)=>bytes.readUInt32LE(start+index*4)!==value))throw badZip();
 }else if(dataEnd!==end||localValues.some((value,index)=>value!==centralValues[index]))throw badZip();
 entry.data=bytes.subarray(extraEnd,dataEnd);
}

function zipDirectory(bytes){
 if(bytes.length<22||bytes.readUInt32LE(0)!==LOCAL_FILE)throw badZip();
 const end=endRecord(bytes);
 const count=bytes.readUInt16LE(end+10);
 if(!count||count>MAX_ZIP_ENTRIES)throw invalid('ZIP 最多包含 200 个文件和目录');
 const start=bytes.readUInt32LE(end+16);
 if(start+bytes.readUInt32LE(end+12)!==end||bytes.readUInt32LE(end+4)!==0||bytes.readUInt16LE(end+8)!==count)throw badZip();
 let cursor=start;
 let uncompressedBytes=0;
 const entries=[], explicit=new Set(), paths=new Map();
 for(let index=0;index<count;index++){
  const entry=validateCentralEntry(bytes,cursor,end);
  cursor=entry.entryEnd;
  uncompressedBytes+=entry.size;
  if(uncompressedBytes>MAX_UNCOMPRESSED_BYTES)throw invalid('ZIP 解压后不能超过 100 MB');
  // Reserve implicit directories too, so case aliases and file/directory conflicts cannot reach the disk.
  let path='',key='';
  for(const [index,part] of entry.parts.entries()){
   path+=(path?'/':'')+part;
   key+=(key?'/':'')+part.normalize('NFC').toLowerCase();
   const directory=entry.directory||index<entry.parts.length-1;
   const known=paths.get(key);
   if(known&&(known.path!==path||known.directory!==directory))throw invalid('ZIP 包含冲突的路径');
   paths.set(key,{path,directory});
  }
  if(explicit.has(key))throw invalid('ZIP 包含重复的文件路径');
  explicit.add(key);
  entries.push(entry);
 }
 if(cursor!==end)throw badZip();
 entries.sort((a,b)=>a.localOffset-b.localOffset);
 if(entries[0].localOffset!==0)throw badZip();
 for(const [index,entry] of entries.entries())readLocalEntry(bytes,entry,entries[index+1]?.localOffset??start);
 const files=entries.filter(entry=>!entry.directory);
 if(!files.length)throw invalid('ZIP 至少需包含一个文件');
 const rootIndex=files.some(({parts})=>parts.length===1&&parts[0]==='index.html');
 const nestedIndexes=files.filter(({parts})=>parts.length===2&&parts[1]==='index.html'&&!parts[0].startsWith('.'));
 const rootPrefix=rootIndex?'':nestedIndexes.length===1?nestedIndexes[0].parts[0]:null;
 const names=files.map(({parts})=>parts.at(-1).toLowerCase());
 const hasServerScripts=names.some(name=>serverExtensions.has(extname(name))||serverNames.has(name));
 const hasIndexHtml=rootPrefix!==null;
 const detectedRuntime=hasIndexHtml&&!hasServerScripts?'static_web':
  names.some(name=>name.endsWith('.py')||pythonManifests.has(name))?'python_backend':
  names.some(name=>nodeEntries.has(name)||name==='package.json')?'node_backend':'unknown';
 return {entries,rootPrefix,hasIndexHtml,hasServerScripts,uncompressedBytes,fileCount:files.length,detectedRuntime};
}

function inflateEntry(entry){
 let bytes=entry.data;
 if(entry.method===8){
  let decoded;
  try{decoded=inflateRawSync(entry.data,{maxOutputLength:Math.max(entry.size,1),info:true});}
  catch{throw badZip();}
  if(decoded.engine.bytesWritten!==entry.compressedSize)throw badZip();
  bytes=decoded.buffer;
 }
 if(bytes.length!==entry.size||crc32(bytes)!==entry.crc)throw badZip();
 return bytes;
}

export function inspectWorkPackage(bytes,fileName,ownerId){
 if(extname(fileName).toLowerCase()!=='.zip')throw invalid('请选择 ZIP 压缩包');
 if(bytes.length>MAX_WORK_PACKAGE_BYTES)throw invalid('ZIP 压缩包不能超过 50 MB',413);
 const {entries,rootPrefix,hasIndexHtml,hasServerScripts,uncompressedBytes,fileCount,detectedRuntime}=zipDirectory(bytes);
 for(const entry of entries)inflateEntry(entry);
 const entryHint={
  static_web:'已检测到'+(rootPrefix?'子目录':'根目录')+' index.html 且无服务端脚本，过审后访客可直接在站内沙箱运行，同时可下载 ZIP。',
  python_backend:'已识别 Python 程序，请在启动清单中填写依赖和启动命令。',
  node_backend:'已识别 Node.js 程序，请在启动清单中填写依赖和启动命令。',
  unknown:hasIndexHtml?'检测到服务端文件，请手动选择程序类型，或单独上传纯前端文件。':
   '未检测到根目录 index.html 或可识别后端入口。若是网页工具，请将 index.html 放在 ZIP 根目录，或手动选择程序类型。'
 }[detectedRuntime];
 return {id:randomUUID(),ownerId,fileName,byteSize:bytes.length,sha256:sha256(bytes),fileCount,
  uncompressedBytes,hasIndexHtml,hasServerScripts,detectedRuntime,entryHint,uploadedAt:new Date().toISOString()};
}

export function sandboxMediaType(path){
 const extension=extname(path).toLowerCase();
 return Object.hasOwn(sandboxTypes,extension)?sandboxTypes[extension]:null;
}

export function sandboxPackageRoot(directory,workId,packageId){
 if(!workIdPattern.test(workId)||!uuidPattern.test(packageId))throw invalid('作品沙箱不存在',404);
 return resolve(directory,workId,packageId);
}

export function sandboxAsset(root,parts){
 const file=resolve(root,...parts);
 if(!file.startsWith(root+sep))throw invalid('作品文件路径无效',404);
 return file;
}

export function prepareStaticPackage(work,{workMediaDir,workSandboxDir}){
 const {packageFile,authorId,id:workId}=work;
 if(!packageFile||packageFile.ownerId!==authorId)throw invalid('作品压缩包不存在',404);
 const file=workPackagePath(workMediaDir,packageFile.id);
 workFileStat(file,packageFile.byteSize);
 const bytes=readFileSync(file);
 if(sha256(bytes)!==packageFile.sha256)throw invalid('作品压缩包校验失败');
 const {entries,rootPrefix,hasIndexHtml,hasServerScripts}=zipDirectory(bytes);
 if(!hasIndexHtml||hasServerScripts)throw invalid('静态应用需包含 index.html，且只能使用前端文件');
 const target=sandboxPackageRoot(workSandboxDir,workId,packageFile.id);
 if(existsSync(target)){
  workFileStat(join(target,'index.html'));
  return null;
 }
 mkdirSync(dirname(target),{recursive:true});
 const staging=mkdtempSync(join(dirname(target),'.extract-'));
 try{
  for(const entry of entries){
   if(entry.directory||(rootPrefix&&entry.parts[0]!==rootPrefix))continue;
   const parts=rootPrefix?entry.parts.slice(1):entry.parts;
   if(!parts.length||parts.some(part=>part.startsWith('.'))||!sandboxMediaType(parts.at(-1)))continue;
   const output=sandboxAsset(staging,parts);
   mkdirSync(dirname(output),{recursive:true});
   writeFileSync(output,inflateEntry(entry),{flag:'wx',mode:0o600});
  }
  workFileStat(join(staging,'index.html'));
  renameSync(staging,target);
  return target;
 }finally{rmSync(staging,{recursive:true,force:true});}
}

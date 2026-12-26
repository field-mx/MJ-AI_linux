import {randomUUID} from 'node:crypto';
import {openSync, closeSync, readSync, lstatSync, fstatSync, constants, createReadStream,
  unlinkSync, renameSync, mkdirSync} from 'node:fs';
import {join, extname} from 'node:path';
import {pipeline} from 'node:stream';
import {requireSameOrigin, decodePathParam} from '../security/http-guard.mjs';
import {stageUpload} from '../storage/stage-upload.mjs';
import {communityVideoRecord, videoTypes, communityLimits} from '../domain/community.mjs';
import {communityError, enabledCommunityActor, checkCommunityQuota, recordCommunityOperation} from '../domain/community-authoring.mjs';

function checkDirectory(dir) {
  if (!dir || !lstatSync(dir).isDirectory()) throw communityError('视频目录不可用。',503);
}
const readOnly = constants.O_RDONLY | (constants.O_NOFOLLOW || 0);
function inspect(file, extension) {
  const fd = openSync(file, readOnly);
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.size > communityLimits.videoBytes) throw communityError('视频大小无效。',413);
    const header = Buffer.alloc(32);
    const length = readSync(fd,header,0,32,0);
    const valid = extension === 'mp4'
      ? length >= 8 && header.toString('latin1',4,8) === 'ftyp'
      : length >= 4 && header.readUInt32BE(0) === 0x1a45dfa3;
    if (!valid) throw communityError('视频格式与文件内容不符。',415);
    return stat.size;
  } finally { closeSync(fd); }
}

export async function uploadCommunityVideo(req,url,c) {
  requireSameOrigin(req,url,c.siteOrigin);
  const check = store => {
    const user = enabledCommunityActor(store,c.requireAuth(req,store).id);
    checkCommunityQuota(store,user.id,['upload'],new Date().toISOString());
    return user.id;
  };
  const ownerId = check(c.readStore());
  const mimeType = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
  if (!Object.hasOwn(videoTypes,mimeType)) throw communityError('仅支持 MP4 或 WebM 视频。',415);
  const extension = videoTypes[mimeType];
  const name = req.headers['x-file-name'];
  if (name !== undefined && extname(decodePathParam(name)).toLowerCase() !== '.' + extension)
    throw communityError('视频扩展名与格式不符。',415);
  const dir = c.communityMediaDir;
  mkdirSync(dir,{recursive:true,mode:0o700});
  checkDirectory(dir);
  const id = randomUUID(), file = join(dir,id + '.' + extension);
  const temp = await stageUpload(req,dir,communityLimits.videoBytes);
  let moved = false;
  try {
    const byteSize = inspect(temp,extension);
    return c.mutateBusinessStore(store => {
      if (check(store) !== ownerId) throw communityError('上传账号已变化。',403);
      const createdAt = new Date().toISOString();
      const video = {id,kind:'video',mimeType,byteSize,extension};
      (store.communityMedia ??= []).push({...video,ownerId,status:'ready',createdAt});
      recordCommunityOperation(store,ownerId,randomUUID(),'upload',id,id,['upload'],createdAt);
      renameSync(temp,file);
      moved = true;
      return {...video,url:'/api/me/community/media/'+id};
    });
  } catch (error) {
    try {
      if (!moved) unlinkSync(temp);
      else if (!c.readStore().communityMedia?.some(row=>row.id===id)) unlinkSync(file);
    } catch {}
    throw error;
  }
}

function rangeFor(value, size) {
  if (value === undefined) return [0,size - 1];
  const match = /^bytes=(\d*)-(\d*)$/i.exec(value);
  if (!match || (!match[1] && !match[2])) return null;
  const first = Number(match[1]), last = Number(match[2]);
  if (![first,last].every(Number.isSafeInteger)) return null;
  if (!match[1]) return last > 0 ? [Math.max(size-last,0),size-1] : null;
  const end = match[2] ? Math.min(last,size-1) : size-1;
  return first <= end ? [first,end] : null;
}

export function sendCommunityVideo(req,res,dir,record) {
  const media = communityVideoRecord(record);
  if (!media) throw communityError('视频不可用。',404);
  const file = join(dir,media.id+'.'+media.extension);
  let fd;
  try {
    checkDirectory(dir);
    const stat = lstatSync(file);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size !== media.byteSize) throw Error('Unavailable');
    fd = openSync(file,readOnly);
    const opened = fstatSync(fd);
    if (!opened.isFile() || opened.size !== media.byteSize || opened.ino !== stat.ino || opened.dev !== stat.dev)
      throw Error('Unavailable');
  } catch {
    if (fd !== undefined) closeSync(fd);
    throw communityError('视频不存在或不可读取。',404);
  }
  try {
    const size = media.byteSize;
    const range = rangeFor(req.headers.range,size);
    const headers = {'accept-ranges':'bytes','content-type':media.mimeType,'cache-control':'private, no-store',
      'x-content-type-options':'nosniff','cross-origin-resource-policy':'same-origin',
      'content-security-policy':"sandbox; default-src 'none'"};
    if (!range) {
      res.writeHead(416,{...headers,'content-range':'bytes */'+size,'content-length':0});
      res.end();
      return true;
    }
    const [start,end] = range;
    headers['content-length'] = end - start + 1;
    if (req.headers.range) headers['content-range'] = `bytes ${start}-${end}/${size}`;
    res.writeHead(req.headers.range ? 206 : 200,headers);
    if (req.method === 'HEAD') res.end();
    else {
      const stream = createReadStream(file,{fd,start,end,autoClose:true});
      fd = undefined;
      pipeline(stream,res,err => { if (err && !res.destroyed) res.destroy(); });
    }
    return true;
  } finally { if (fd !== undefined) closeSync(fd); }
}

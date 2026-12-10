import {createHash} from 'node:crypto';
import {closeSync, createReadStream, fstatSync, openSync, readSync, renameSync, rmSync} from 'node:fs';
import {join} from 'node:path';
import {isActiveCreator} from '../domain/creator-profile.mjs';
import {invalid} from '../domain/task-category.mjs';
import {decodePathParam, requireSameOrigin, SANDBOX_CSP} from '../security/http-guard.mjs';
import {stageUpload} from '../storage/stage-upload.mjs';
import {
  isPrivateSourceHeader, PRIVATE_SOURCE_HEADER_BYTES, PRIVATE_SOURCE_MAX_BYTES, PRIVATE_SOURCE_MIN_BYTES
} from '../../src/modules/private-source-format.js';

const easyWriteTarget = '/api/me/tools/easywrite/private-source';
const workTarget = /^\/api\/me\/works\/([^/]+)\/private-source$/;
const privateHeaders = {
  'cache-control': 'private, no-store',
  'x-content-type-options': 'nosniff',
  'cross-origin-resource-policy': 'same-origin',
  'referrer-policy': 'no-referrer'
};

function requireOwner(req, ctx, tool, id) {
  const store = ctx.readStore();
  const user = ctx.requireAuth(req, store);
  const ownerId = tool ? ctx.easyWriteAuthorId() : (store.creatorWorks || [])
    .find(work => work.id === id && !work.deletedAt)?.authorId;
  if (!isActiveCreator(user) || user.id !== ownerId) throw invalid('私有源包不存在或无权访问', 404);
  const expected = req.headers['x-private-source-owner'];
  if ((req.method === 'PUT' || expected !== undefined) && expected !== encodeURIComponent(user.id)) {
    throw invalid('账号状态已改变，请重新打开私有源包页面', 409);
  }
  return user.id;
}

function sourcePath(directory, tool, id, userId) {
  const key = createHash('sha256').update(JSON.stringify([tool ? 'tool' : 'work', id, userId])).digest('hex');
  return join(directory, key + '.mjsrc');
}

function readSource(req, res, path) {
  let fd;
  try {
    fd = openSync(path, 'r');
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.size < PRIVATE_SOURCE_MIN_BYTES || stat.size > PRIVATE_SOURCE_MAX_BYTES) throw invalid('密文包文件不可用', 503);
    res.writeHead(200, {
      ...privateHeaders,
      'content-type': 'application/octet-stream',
      'content-length': stat.size,
      'content-disposition': 'attachment; filename="private-source.mjsrc"',
      'content-security-policy': SANDBOX_CSP
    });
    if (req.method === 'HEAD') res.end();
    else {
      const stream = createReadStream(path, {fd, autoClose: true});
      fd = undefined;
      res.on('close', () => stream.destroy());
      stream.on('error', () => res.destroy()).pipe(res);
    }
    return true;
  } catch (error) {
    if (error.code === 'ENOENT') {
      if (req.method === 'HEAD') {
        res.writeHead(204, {...privateHeaders, 'content-type': 'application/octet-stream'});
        res.end();
        return true;
      }
      throw invalid('尚未保存加密源包', 404);
    }
    if (error.status) throw error;
    throw invalid('密文包文件暂无法读取', 503);
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

function validateEnvelope(path) {
  const fd = openSync(path, 'r');
  try {
    const size = fstatSync(fd).size;
    const header = Buffer.alloc(PRIVATE_SOURCE_HEADER_BYTES);
    if (size < PRIVATE_SOURCE_MIN_BYTES || size > PRIVATE_SOURCE_MAX_BYTES
        || readSync(fd, header, 0, header.length, 0) !== header.length || !isPrivateSourceHeader(header)) {
      throw invalid('上传文件不是受支持的私有源包密文');
    }
  } finally {
    closeSync(fd);
  }
}

export async function handlePrivateSource(req, res, url, ctx) {
  const tool = url.pathname === easyWriteTarget;
  const match = workTarget.exec(url.pathname);
  if (!tool && !match) return false;
  if (!['GET', 'HEAD', 'PUT'].includes(req.method)) throw invalid('不支持的私有源包操作', 405);
  if (req.method === 'PUT') requireSameOrigin(req, url, ctx.siteOrigin);
  const id = tool ? 'easywrite' : decodePathParam(match[1], '作品编号无效');
  const userId = requireOwner(req, ctx, tool, id);
  const destination = sourcePath(ctx.directory, tool, id, userId);
  if (req.method !== 'PUT') return readSource(req, res, destination);
  if (req.headers['content-type'] !== 'application/octet-stream') throw invalid('请上传加密后的二进制源包', 415);
  const temporary = await stageUpload(req, ctx.directory, PRIVATE_SOURCE_MAX_BYTES, {durable: true});
  try {
    validateEnvelope(temporary);
    requireOwner(req, ctx, tool, id);
    // Both paths share a directory, so readers see the old or the complete replacement.
    renameSync(temporary, destination);
    res.writeHead(204, privateHeaders);
    res.end();
    return true;
  } finally {
    rmSync(temporary, {force: true});
  }
}

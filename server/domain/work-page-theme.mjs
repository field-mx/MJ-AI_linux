import {openSync, lstatSync, readFileSync, closeSync, fstatSync, constants, renameSync, rmSync} from 'node:fs';
import {createHash, timingSafeEqual} from 'node:crypto';
import {join} from 'node:path';
import {communityThemeImage, workThemeImage, workThemePreviewPath, validatePageTheme, savedPageTheme} from '../../src/modules/work-page-theme.js';
import {inspectCommunityImage, resolveCommunityMedia, validateCommunityImage} from './community.mjs';
import {invalid} from './task-category.mjs';
import {stageUpload} from '../storage/stage-upload.mjs';

export {savedPageTheme};

const maxBytes = 5 * 1024 * 1024;
const types = {'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp'};
const sha256 = value => createHash('sha256').update(value).digest('hex');
const scopedFile = (directory, workId, authorId, name) =>
  join(directory, sha256(JSON.stringify([workId, authorId])) + '-' + name);
const missing = () => invalid('主题背景图片不存在或未公开', 404);

function safeRead(file) {
  if (!lstatSync(file).isFile()) throw missing();
  const fd = openSync(file, constants.O_RDONLY | (constants.O_NOFOLLOW || 0));
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.size < 1 || stat.size > maxBytes) throw missing();
    const bytes = readFileSync(fd);
    if (bytes.length !== stat.size) throw missing();
    return bytes;
  } finally {
    closeSync(fd);
  }
}

function readScoped(match, context, workId, authorId) {
  if (!match || match[1] !== workId) throw missing();
  const bytes = safeRead(scopedFile(context.themeMediaDir, workId, authorId, match[2] + '.' + match[3]));
  const details = inspectCommunityImage(bytes);
  if (types[details.mimeType] !== match[3] || sha256(bytes) !== match[2]) throw missing();
  return {bytes, mimeType: details.mimeType};
}

function readCommunity(match, store, context) {
  const media = resolveCommunityMedia(store, match[1]);
  const bytes = safeRead(join(context.communityMediaDir, media.id + '.' + media.extension));
  validateCommunityImage(bytes, media);
}

export function prepareWorkPageTheme(body, store, context, workId, authorId) {
  let theme;
  try {
    theme = validatePageTheme(body);
  } catch (error) {
    throw invalid(error.message);
  }
  const {url} = theme.backgroundImage;
  if (url) {
    try {
      const community = communityThemeImage.exec(url);
      if (community) readCommunity(community, store, context);
      else readScoped(workThemeImage.exec(url), context, workId, authorId);
    } catch {
      throw invalid('请选择此作品的已上传图片或可公开访问的站内社区图片');
    }
  }
  return theme;
}

export async function uploadThemeImage(req, context, workId, authorId, reauthorize) {
  const mimeType = req.headers['content-type'];
  if (!Object.hasOwn(types, mimeType)) throw invalid('仅支持 PNG、JPEG 或 WebP 图片');
  let temporary;
  try {
    temporary = await stageUpload(req, context.themeMediaDir, maxBytes, {durable: true});
    const bytes = safeRead(temporary);
    let details;
    try {
      details = inspectCommunityImage(bytes);
    } catch {
      throw invalid('图片内容或尺寸无效');
    }
    if (details.mimeType !== mimeType) throw invalid('图片类型与内容不符');
    reauthorize();
    const name = sha256(bytes) + '.' + types[mimeType];
    const file = scopedFile(context.themeMediaDir, workId, authorId, name);
    try {
      renameSync(temporary, file);
    } catch (error) {
      if (!['EEXIST', 'EPERM'].includes(error.code) || !safeRead(file).equals(bytes)) throw error;
    }
    return {url: '/api/public/works/' + workId + '/theme-bg/' + name, ...details};
  } catch (error) {
    if (error.status === 413) throw invalid('主题背景图片不能超过 5 MB');
    throw error;
  } finally {
    if (temporary) rmSync(temporary, {force: true});
  }
}

export function themePreviewUrl(req, context, publicUrl) {
  const image = workThemeImage.exec(publicUrl);
  if (!image) return null;
  const path = '/api/me/works/' + image[1] + '/page-theme/background/' + image[2] + '.' + image[3];
  const signature = context.themePreviewSignature(req, path);
  return signature ? path + '?preview=' + signature : null;
}

export function serveThemePreview(req, res, url, context, workId, authorId) {
  const proof = url.searchParams.get('preview');
  const fetchSite = req.headers['sec-fetch-site'];
  const signature = context.themePreviewSignature(req, url.pathname);
  if ((fetchSite && fetchSite !== 'same-origin') || (req.headers.origin && req.headers.origin !== context.siteOrigin)
      || !signature || !/^[a-f0-9]{64}$/.test(proof) || url.search !== '?preview=' + proof
      || !timingSafeEqual(Buffer.from(proof, 'hex'), Buffer.from(signature, 'hex'))) throw missing();
  return serveScopedThemeImage(req, res, workThemePreviewPath.exec(url.pathname), context, workId, authorId);
}

export function serveThemeImage(req, res, url, theme, context, workId, authorId) {
  if (savedPageTheme(theme)?.backgroundImage.url !== url.pathname) throw missing();
  return serveScopedThemeImage(req, res, workThemeImage.exec(url.pathname), context, workId, authorId);
}

function serveScopedThemeImage(req, res, path, context, workId, authorId) {
  if (req.method !== 'GET' && req.method !== 'HEAD') throw invalid('仅支持读取主题图片', 405);
  let image;
  try {
    image = readScoped(path, context, workId, authorId);
  } catch {
    throw missing();
  }
  res.writeHead(200, {
    'cache-control': 'private, no-store',
    'content-type': image.mimeType,
    'content-length': image.bytes.length,
    'x-content-type-options': 'nosniff',
    'cross-origin-resource-policy': 'same-origin'
  });
  res.end(req.method === 'HEAD' ? undefined : image.bytes);
  return true;
}

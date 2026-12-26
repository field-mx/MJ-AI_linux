import {prepareWorkPageTheme, savedPageTheme, serveThemeImage, serveThemePreview, themePreviewUrl, uploadThemeImage} from '../domain/work-page-theme.mjs';
import {workThemeImage, workThemePreviewPath} from '../../src/modules/work-page-theme.js';
import {createReadStream, statSync} from 'node:fs';
import {join} from 'node:path';
import modelAssets from '../../src/tools/easywrite/model-assets.js';
import {communityAvatarUrl} from '../domain/community.mjs';
import {creatorProfile, findCreator, isActiveCreator, publicEasyWriteAuthor} from '../domain/creator-profile.mjs';
import {invalid} from '../domain/task-category.mjs';
import {isWorkAdmin} from '../domain/works.mjs';
import {requireSameOrigin} from '../security/http-guard.mjs';

const base = '/tools/easywrite';
const contentTypes = {
  html: 'text/html; charset=utf-8',
  css: 'text/css; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  mjs: 'text/javascript; charset=utf-8',
  json: 'application/json; charset=utf-8',
  wasm: 'application/wasm',
  onnx: 'application/octet-stream',
  txt: 'text/plain; charset=utf-8'
};
const pageFiles = new Map([
  ['', 'index.html'],
  ['index.html', 'index.html'],
  ['easywrite.css', 'easywrite.css'],
  ['easywrite.js', 'easywrite.js'],
  ['trial.js', 'trial.js'],
  ['ink.js', 'ink.js'],
  ['recognition-worker.js', 'recognition-worker.js'],
  ['model-assets.js', 'model-assets.js'],
  ['dock/theme-boot.js', '../../theme-boot.js'],
  ['dock/motion-primitives.js', '../../modules/motion-primitives.js'],
  ['dock/motion-primitives.css', '../../styles/motion-primitives.css'],
  ['dock/site-theme.js', '../../modules/site-theme.js'],
  ['dock/theme-modes.css', '../../styles/theme-modes.css'],
  ['dock/work-creator.js', '../../modules/work-creator.js'],
  ['dock/work-creator.css', '../../styles/work-creator.css'],
  ['dock/like-button.js', '../../modules/like-button.js'],
  ['dock/like-button.css', '../../styles/like-button.css'],
  ['dock/work-comments.js', '../../modules/work-comments.js'],
  ['dock/work-comments.css', '../../styles/work-comments.css'],
  ['dock/global-dock.js', '../../modules/global-dock.js'],
  ['dock/mobile-drawer.js', '../../modules/mobile-drawer.js'],
  ['dock/shared-ui.js', '../../modules/shared-ui.js'],
  ['dock/router.js', '../../modules/router.js'],
  ['dock/theme-contrast.js', '../../modules/theme-contrast.js'],
  ['dock/work-page-theme.js', '../../modules/work-page-theme.js'],
  ['dock/page-theme-style.js', '../../modules/page-theme-style.js'],
  ['dock/global-dock.css', '../../styles/global-dock.css'],
  ['dock/page-theme.css', '../../styles/page-theme.css'],
  ['dock/work-theme-runtime.js', '../../modules/work-theme-runtime.js'],
  ['dock/work-card.js', '../../modules/work-card.js'],
  ['dock/work-studio-editor.js', '../../modules/work-studio-editor.js'],
  ['dock/api-client.js', '../../modules/api-client.js'],
  ['dock/work-theme-frames.css', '../../styles/work-theme-frames.css'],
  ['dock/work-studio.css', '../../styles/work-studio.css']
]);
const assetPrefix = 'assets/' + modelAssets.revision + '/';
const modelFiles = new Map(modelAssets.files.map(({path, bytes}) => [path, bytes]));
export const defaultEasyWriteAssetDir = '/opt/mijie/tool-assets/easywrite/' + modelAssets.revision;
const policy = [
  "default-src 'none'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self'",
  "worker-src 'self'",
  "connect-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'none'",
  "form-action 'none'"
].join('; ');

const api = '/api/easywrite';
const adminApi = '/api/admin/works/easywrite';
const requestIdPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;

function trialAuthor(store, id) {
  const user = id && findCreator(store, id);
  if (!user) return null;
  return {
    id: user.id,
    name: typeof user.name === 'string' ? user.name.slice(0, 80) : '',
    avatarUrl: communityAvatarUrl(user),
    signature: creatorProfile(store, user).signature
  };
}

function trialStatus(store, trial, user) {
  const {authorId, recognitionLimit, used} = trial;
  const author = publicEasyWriteAuthor(store, authorId, user?.id);
  const limit = authorId && !author ? 0 : recognitionLimit;
  return {
    author,
    pageTheme: author ? savedPageTheme(trial.pageTheme) : null,
    limit,
    remaining: limit === null || !user ? null : Math.max(0, limit - used),
    viewerId: user?.id ?? null,
    canConfigure: Boolean(user && authorId === user.id),
    offlineAllowed: authorId === null
  };
}

function expectFields(body, fields) {
  if (!body || typeof body !== 'object' || Array.isArray(body)
      || Object.keys(body).length !== fields.length || !fields.every(key => Object.hasOwn(body, key))) {
    throw invalid('EasyWrite 请求字段无效');
  }
}

export function isEasyWriteAuthorAvatar(store, trial, id) {
  const user = trial.authorId === id && findCreator(store, id);
  return Boolean(user && communityAvatarUrl(user));
}

export async function handleEasyWriteApi(req, res, url, ctx) {
  const path = url.pathname;
  const recognition = path === api + '/recognitions';
  const theme = path === api + '/page-theme';
  const background = path === api + '/page-theme/background';
  const image = workThemeImage.exec(path)?.[1] === 'easywrite';
  const preview = workThemePreviewPath.exec(path)?.[1] === 'easywrite';
  if (preview) {
    const store = ctx.readStore();
    const author = ctx.sessionUser(req, store);
    if (!isActiveCreator(author) || ctx.easyWriteStore.read().authorId !== author.id) {
      throw invalid('主题背景图片不存在或未公开', 404);
    }
    return serveThemePreview(req, res, url, ctx, 'easywrite', author.id);
  }
  if (theme || background || image) {
    if (image) {
      const store = ctx.readStore();
      const trial = ctx.easyWriteStore.read();
      if (!trial.authorId || !findCreator(store, trial.authorId)) throw invalid('主题背景图片不存在或未公开', 404);
      return serveThemeImage(req, res, url, trial.pageTheme, ctx, 'easywrite', trial.authorId);
    }
    const owner = store => {
      const session = ctx.requireAuth(req, store);
      if (!isActiveCreator(session) || ctx.easyWriteStore.read().authorId !== session.id) {
        throw invalid('仅已绑定的上传者可设置页面主题', 403);
      }
      return session.id;
    };
    const authorId = owner(ctx.readStore());
    if (background ? req.method !== 'POST' : !['PUT', 'DELETE'].includes(req.method)) {
      throw invalid('不支持的页面主题操作', 405);
    }
    requireSameOrigin(req, url, ctx.siteOrigin, {requireJson: req.method === 'PUT'});
    if (background) {
      const backgroundImage = await uploadThemeImage(req, ctx, 'easywrite', authorId, () => {
        if (owner(ctx.readStore()) !== authorId) throw invalid('仅已绑定的上传者可设置页面主题', 403);
      });
      ctx.sendJson(res, 201, {backgroundImage, previewUrl: themePreviewUrl(req, ctx, backgroundImage.url)}, {'cache-control': 'private, no-store'});
    } else {
      const body = req.method === 'PUT' ? await ctx.readBody(req, 16384) : null;
      const store = ctx.readStore();
      if (owner(store) !== authorId) throw invalid('仅已绑定的上传者可设置页面主题', 403);
      const pageTheme = req.method === 'PUT' ? prepareWorkPageTheme(body, store, ctx, 'easywrite', authorId) : null;
      ctx.easyWriteStore.saveTheme(authorId, pageTheme);
      ctx.sendJson(res, 200, {pageTheme}, {'cache-control': 'private, no-store'});
    }
    return true;
  }
  if (path !== api && path !== adminApi && !recognition) return false;
  const send = (payload, status = 200) => {
    ctx.sendJson(res, status, payload, {'cache-control': 'private, no-store'});
    return true;
  };
  if (recognition ? req.method !== 'POST' : !['GET', 'PUT'].includes(req.method)) {
    throw invalid('不支持的 EasyWrite 操作', 405);
  }

  let body;
  if (req.method !== 'GET') {
    requireSameOrigin(req, url, ctx.siteOrigin, {requireJson: true});
    body = await ctx.readBody(req, 1024);
  }
  const store = ctx.readStore();
  const session = ctx.sessionUser(req, store);
  const user = isActiveCreator(session) ? session : null;

  if (path === adminApi) {
    if (!session) throw invalid('请先登录', 401);
    if (!isWorkAdmin(user)) throw invalid('仅管理员可绑定 EasyWrite 上传者', 403);
    if (req.method === 'GET') {
      const trial = ctx.easyWriteStore.read();
      return send({author: trialAuthor(store, trial.authorId)});
    }
    expectFields(body, ['creatorId']);
    if (typeof body.creatorId !== 'string' || !body.creatorId.trim() || body.creatorId.length > 100) {
      throw invalid('请输入有效的公开作者 ID');
    }
    const author = trialAuthor(store, body.creatorId.trim());
    if (!author) throw invalid('找不到可公开访问的作者主页', 404);
    ctx.easyWriteStore.bindAuthor(author.id);
    return send({author});
  }

  if (req.method === 'GET') {
    return send(trialStatus(ctx.publicWorksStore(store), ctx.easyWriteStore.read(user?.id), user));
  }
  if (req.method === 'PUT') {
    if (!session) throw invalid('请先登录', 401);
    if (!user) throw invalid('仅已绑定的上传者可设置 EasyWrite 试用规则', 403);
    expectFields(body, ['limit']);
    if (body.limit !== null && (!Number.isSafeInteger(body.limit) || body.limit < 0)) {
      throw invalid('试用上限必须是大于或等于 0 的整数，完全开放请选择不限');
    }
    const trial = ctx.easyWriteStore.saveLimit(user.id, body.limit);
    return send(trialStatus(ctx.publicWorksStore(store), trial, user));
  }

  expectFields(body, ['requestId', 'viewerId', 'automatic']);
  if (typeof body.requestId !== 'string' || !requestIdPattern.test(body.requestId)
      || (body.viewerId !== null && typeof body.viewerId !== 'string')
      || typeof body.automatic !== 'boolean') {
    throw invalid('识别请求标识无效');
  }
  const {trial, denial} = ctx.easyWriteStore.authorize(user?.id ?? null, {
    ...body,
    requestId: body.requestId.toLowerCase()
  }, id => Boolean(findCreator(store, id)));
  const status = trialStatus(ctx.publicWorksStore(store), trial, user);
  return denial ? send({...status, error: denial[1]}, denial[0]) : send(status);
}

export function handleEasyWrite(req, res, url, publicRoot) {
  const pathname = url.pathname;
  if (pathname !== base && !pathname.startsWith(base + '/')) return false;

  const headers = {'x-content-type-options': 'nosniff', 'cache-control': 'no-store',
    'cross-origin-resource-policy': 'same-origin'};
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, {...headers, allow: 'GET, HEAD'});
    res.end();
    return true;
  }
  if (pathname === base) {
    res.writeHead(308, {...headers, location: base + '/' + url.search});
    res.end();
    return true;
  }

  const requested = pathname.slice(base.length + 1);
  const pageName = pageFiles.get(requested);
  const modelName = requested.startsWith(assetPrefix) ? requested.slice(assetPrefix.length) : '';
  const modelBytes = modelFiles.get(modelName);
  const modelRoot = process.env.EASYWRITE_ASSET_DIR || defaultEasyWriteAssetDir;
  const file = pageName ? join(publicRoot, 'tools', 'easywrite', pageName)
    : modelBytes ? join(modelRoot, modelName) : null;
  const stat = file && statSync(file, {throwIfNoEntry: false});
  if (!stat?.isFile() || (modelBytes && modelBytes !== stat.size)) {
    res.writeHead(404, {...headers, 'content-type': contentTypes.txt});
    res.end(req.method === 'HEAD' ? undefined : 'Not found');
    return true;
  }

  if (modelBytes) headers['cache-control'] = 'public, max-age=31536000, immutable';
  if (pageName === 'index.html') {
    // Prevent intermediaries from injecting scripts into the tool document.
    headers['cache-control'] = 'private, no-store, max-age=0, must-revalidate, no-transform';
  }
  const extension = file.slice(file.lastIndexOf('.') + 1);
  if (pageName === 'index.html' || pageName === 'recognition-worker.js' || modelName === 'ort/ort-wasm-simd-threaded.mjs') {
    headers['cross-origin-opener-policy'] = 'same-origin';
    headers['cross-origin-embedder-policy'] = 'require-corp';
    headers['content-security-policy'] = pageName === 'index.html' ? policy + "; img-src 'self'" : policy;
  }
  res.writeHead(200, {
    ...headers,
    'content-type': contentTypes[extension],
    'content-length': stat.size
  });
  if (req.method === 'HEAD') res.end();
  else createReadStream(file).on('error', () => res.destroy()).pipe(res);
  return true;
}

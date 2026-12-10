import {createReadStream, statSync} from 'node:fs';
import {join} from 'node:path';
import modelAssets from '../../src/tools/easywrite/model-assets.js';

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
  ['ink.js', 'ink.js'],
  ['recognition-worker.js', 'recognition-worker.js'],
  ['model-assets.js', 'model-assets.js']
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

export function handleEasyWrite(req, res, url, publicRoot) {
  const pathname = url.pathname;
  if (pathname !== base && !pathname.startsWith(base + '/')) return false;

  const headers = {'x-content-type-options': 'nosniff', 'cache-control': 'no-store'};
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
  if (pageName === 'index.html' || pageName === 'recognition-worker.js') {
    headers['content-security-policy'] = policy;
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

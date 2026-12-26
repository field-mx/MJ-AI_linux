import {createHash} from 'node:crypto';
import {open} from 'node:fs/promises';
import {extname} from 'node:path';
import {promisify} from 'node:util';
import {brotliCompress, constants, gzip} from 'node:zlib';

const gzipAsync = promisify(gzip);
const brotliAsync = promisify(brotliCompress);
const compressible = new Set(['.html', '.css', '.js', '.mjs', '.svg', '.json']);
const maxTextBytes = 2 * 1024 * 1024;
const maxCacheBytes = 4 * 1024 * 1024;
const maxEntries = 250;

// File identity also catches an atomic release which preserved the timestamp.
export function fileStamp(info) {
  return [info.dev, info.ino, info.size, info.mtimeNs, info.ctimeNs].join(':');
}

export function chooseEncoding(header = '', canCompress = true) {
  const weights = new Map();
  for (const part of header.toLowerCase().split(',')) {
    const [name, ...params] = part.trim().split(/\s*;\s*/);
    const q = params.find(item => /^q\s*=/.test(item));
    const match = q?.match(/^q\s*=\s*(0(?:\.\d{0,3})?|1(?:\.0{0,3})?|\.\d{1,3})$/);
    weights.set(name, q ? Number(match?.[1] || 0) : 1);
  }
  const quality = name => canCompress ? weights.get(name) ?? weights.get('*') ?? 0 : 0;
  const br = quality('br'), gz = quality('gzip'), identity = weights.get('identity');
  if (identity > Math.max(br, gz)) return 'identity';
  if (br > 0 && br >= gz) return 'br';
  if (gz > 0) return 'gzip';
  return identity === 0 || (identity === undefined && weights.get('*') === 0) ? null : 'identity';
}

export function matchesETag(header, etag) {
  return header?.split(',').some(part => {
    const tag = part.trim();
    return tag === '*' || tag.replace(/^W\//, '') === etag;
  });
}

function variant(bytes) {
  // Small zlib outputs can otherwise retain the entire backing slab.
  const body = bytes.byteLength === bytes.buffer.byteLength
    ? bytes : Buffer.allocUnsafeSlow(bytes.length);
  if (body !== bytes) bytes.copy(body);
  const etag = '"' + createHash('sha256').update(body).digest('base64url') + '"';
  return {body, size:body.length, etag};
}

async function prepare(file, info) {
  const handle = await open(file, 'r');
  try {
    const size = Number(info.size);
    if (!compressible.has(extname(file).toLowerCase()) || size > maxTextBytes) {
      // Only the digest and length survive this pass. Stream the body on GET.
      const hash = createHash('sha256');
      for await (const chunk of handle.createReadStream({autoClose:false})) hash.update(chunk);
      if (fileStamp(await handle.stat({bigint:true})) !== fileStamp(info)) return null;
      return {identity:{body:null, size, etag:'"' + hash.digest('base64url') + '"'}};
    }
    const raw = Buffer.allocUnsafeSlow(size);
    for (let offset = 0; offset < size;) {
      const {bytesRead} = await handle.read(raw, offset, size - offset, offset);
      if (!bytesRead) return null;
      offset += bytesRead;
    }
    if (fileStamp(await handle.stat({bigint:true})) !== fileStamp(info)) return null;
    const [gz, br] = await Promise.all([
      gzipAsync(raw),
      brotliAsync(raw, {params:{[constants.BROTLI_PARAM_QUALITY]:5}})
    ]);
    return {identity:variant(raw), gzip:variant(gz), br:variant(br)};
  } finally {
    await handle.close();
  }
}

export function createStaticCache(load = prepare) {
  const ready = new Map(), pending = new Map(), queue = [];
  let bytes = 0, running = 0;

  function evict(file) {
    bytes -= ready.get(file).weight;
    ready.delete(file);
  }

  async function run(file, info) {
    // Two cold files at a time bound transient buffers on small servers.
    if (running === 2) await new Promise(resolve => queue.push(resolve));
    else running++;
    try {
      return await load(file, info);
    } finally {
      if (queue.length) queue.shift()();
      else running--;
    }
  }

  function get(file, info) {
    const stamp = fileStamp(info);
    const hit = ready.get(file);
    if (hit?.stamp === stamp) {
      ready.delete(file);
      ready.set(file, hit);
      return Promise.resolve(hit.variants);
    }
    if (hit) evict(file);
    const previous = pending.get(file);
    if (previous?.stamp === stamp) return previous.promise;

    const task = {stamp};
    pending.set(file, task);
    task.promise = run(file, info).then(variants => {
      // A newer version may have completed while this one was compressing.
      if (!variants || pending.get(file) !== task) return null;
      const weight = Object.values(variants).reduce((n, value) =>
        n + (value.body?.buffer.byteLength ?? 0) + 2 * value.etag.length,
        1024 + 2 * (file.length + stamp.length));
      if (weight < maxCacheBytes) {
        while (ready.size >= maxEntries || bytes + weight >= maxCacheBytes) {
          evict(ready.keys().next().value);
        }
        ready.set(file, {stamp, variants, weight});
        bytes += weight;
      }
      return variants;
    }).finally(() => {
      if (pending.get(file) === task) pending.delete(file);
    });
    return task.promise;
  }

  return {get, get size() { return ready.size; }, get bytes() { return bytes; }};
}

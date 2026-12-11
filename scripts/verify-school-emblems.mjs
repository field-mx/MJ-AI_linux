import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const project = resolve(import.meta.dirname, '..');
const pngSignature = Buffer.from('89504e470d0a1a0a', 'hex');
const expectedCounts = {'985': 39, '香港高校': 8};

function sourceUrl(value) {
  const url = new URL(value);
  assert.ok(['http:', 'https:'].includes(url.protocol) && !url.username && !url.password);
  return url;
}

export function verifyEmblemImage(bytes, ext, id) {
  assert.ok(bytes.length > 200 && bytes.length < 120 * 1024, `${id}: unsupported size`);
  if (ext === 'svg') {
    const svg = bytes.toString('utf8');
    assert.match(svg, /^\s*(?:<\?xml version=['"]1\.[01]['"](?:\s+encoding=['"]UTF-8['"])?\s*\?>\s*)?<svg[\s>]/i, `${id}: invalid SVG root`);
    assert.doesNotMatch(svg, /<!|<\?(?!xml version)|<(?:[^\s/<>]+:)?(?:script|foreignObject|style|image|iframe|object|embed|a|link|animate\w*|set|audio|video)\b|[\s:]on[\w:-]+\s*=|javascript\s*:|@import|&(?:#|[a-z]+;)|(?:xlink:)?href\s*=\s*(?!["']#)|url\s*\(\s*(?!["']?#)/i, `${id}: unsafe SVG content`);
    for (const match of svg.matchAll(/(?:https?:\/\/|\/\/)[^\s'"<>]+/gi)) {
      assert.ok(['http://www.w3.org/2000/svg', 'http://www.w3.org/1999/xlink'].includes(match[0]), `${id}: external SVG address`);
    }
    return;
  }

  assert.ok(bytes.length >= 3_000 && bytes.length <= 40 * 1024, `${id}: bitmap outside 3–40 KB`);
  let width, height, alpha;
  if (ext === 'png') {
    assert.ok(bytes.subarray(0, 8).equals(pngSignature) &&
      bytes.readUInt32BE(8) === 13 && bytes.toString('ascii', 12, 16) === 'IHDR' &&
      bytes.subarray(-12).equals(Buffer.from('0000000049454e44ae426082', 'hex')), `${id}: invalid PNG signature or structure`);
    width = bytes.readUInt32BE(16);
    height = bytes.readUInt32BE(20);
    alpha = [4, 6].includes(bytes[25]) || bytes.includes(Buffer.from('tRNS'));
  } else if (ext === 'webp') {
    assert.equal(bytes.toString('ascii', 0, 4), 'RIFF', `${id}: invalid WebP signature`);
    assert.equal(bytes.toString('ascii', 8, 12), 'WEBP', `${id}: invalid WebP signature`);
    assert.equal(bytes.readUInt32LE(4) + 8, bytes.length, `${id}: invalid WebP size`);
    const chunk = bytes.toString('ascii', 12, 16);
    if (chunk === 'VP8X') {
      width = bytes.readUIntLE(24, 3) + 1;
      height = bytes.readUIntLE(27, 3) + 1;
      alpha = (bytes[20] & 16) !== 0 && (bytes[20] & 2) === 0;
    } else if (chunk === 'VP8L' && bytes[20] === 0x2f) {
      const bits = bytes.readUInt32LE(21);
      width = (bits & 0x3fff) + 1;
      height = ((bits >>> 14) & 0x3fff) + 1;
      alpha = ((bits >>> 28) & 1) === 1;
    }
  } else if (ext === 'jpg' || ext === 'jpeg') {
    assert.ok(bytes.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex')) &&
      bytes.subarray(-2).equals(Buffer.from('ffd9', 'hex')), `${id}: invalid JPEG signature`);
    assert.fail(`${id}: convert the JPEG to a transparent PNG or WebP`);
  }
  assert.ok(width > 0 && width <= 128 && height > 0 && height <= 128 && alpha, `${id}: expected a 128×128 or smaller bitmap with alpha`);
}

export function verifySchoolEmblems(schools, assetRoot = join(project, 'src/assets/schools')) {
  const ids = new Set();
  const files = new Set();
  const counts = new Map();
  const verified = new Map();

  for (const school of schools) {
    const {id, name, shortName, abbr, pinyin, tier, officialSite, emblemUrl, emblemSourceUrl, verifiedAt} = school;
    assert.match(id, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    assert.ok(!ids.has(id) && name && shortName && abbr, `${id}: duplicate or incomplete school`);
    ids.add(id);
    assert.match(pinyin, /^[a-z]+$/);
    assert.ok(['985', '211', '香港高校'].includes(tier), `${id}: unexpected category`);
    counts.set(tier, (counts.get(tier) || 0) + 1);
    assert.match(sourceUrl(officialSite).hostname, /\.(?:edu\.cn|edu\.hk|hku\.hk|eduhk\.hk)$/);
    assert.equal(typeof school.verified, 'boolean', `${id}: expected verification status`);
    if (!school.verified) {
      assert.equal(emblemUrl, null, `${id}: an unverified asset cannot be published`);
      assert.equal(emblemSourceUrl, null);
      assert.equal(verifiedAt, null);
      continue;
    }
    sourceUrl(emblemSourceUrl);
    assert.match(verifiedAt, /^\d{4}-\d{2}-\d{2}$/, `${id}: expected verification date`);
    assert.ok(Number.isFinite(Date.parse(verifiedAt)), `${id}: invalid verification date`);
    assert.match(emblemUrl, new RegExp(`^/assets/schools/${id}\\.(svg|png|webp|jpe?g)$`), `${id}: expected same-origin asset`);
    const nameOnDisk = emblemUrl.split('/').at(-1);
    files.add(nameOnDisk);
    const bytes = readFileSync(join(assetRoot, nameOnDisk));
    verifyEmblemImage(bytes, nameOnDisk.split('.').at(-1), id);
    verified.set(tier, (verified.get(tier) || 0) + 1);
  }
  for (const [tier, count] of Object.entries(expectedCounts)) assert.equal(counts.get(tier), count);
  assert.ok(counts.get('211') >= 29 && counts.get('211') <= 31);
  assert.deepEqual(readdirSync(assetRoot).sort(), [...files].sort(), 'unexpected or missing school assets');
  return {counts, verified};
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const schools = JSON.parse(readFileSync(join(project, 'config/schools.json'), 'utf8'));
  const {counts, verified} = verifySchoolEmblems(schools);
  for (const [tier, count] of counts) console.log(`${tier}: ${verified.get(tier) || 0}/${count} verified`);
}

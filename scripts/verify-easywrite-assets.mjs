import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {stat} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import assets from '../src/tools/easywrite/model-assets.js';
import {defaultEasyWriteAssetDir} from '../server/routes/easywrite.mjs';

const root = resolve(process.argv[2] || process.env.EASYWRITE_ASSET_DIR || defaultEasyWriteAssetDir);
for (const {path, bytes, sha256} of assets.files) {
  const file = join(root, path);
  const info = await stat(file);
  if (!info.isFile() || info.size !== bytes) throw new Error('EasyWrite asset size mismatch: ' + path);
  const hash = createHash('sha256');
  for await (const data of createReadStream(file)) hash.update(data);
  if (hash.digest('hex') !== sha256) throw new Error('EasyWrite asset SHA-256 mismatch: ' + path);
}
console.log('Verified ' + assets.files.length + ' EasyWrite assets for ' + assets.revision + ' at ' + root);

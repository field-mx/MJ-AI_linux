import {randomUUID} from 'node:crypto';
import {rmSync} from 'node:fs';
import {mkdir, open} from 'node:fs/promises';
import {join} from 'node:path';
import {invalid} from '../domain/task-category.mjs';

export async function stageUpload(req, directory, maxBytes, {durable = false} = {}) {
  const tooLarge = () => invalid('上传文件超过大小限制', 413);
  if (Number(req.headers['content-length']) > maxBytes) throw tooLarge();
  await mkdir(directory, {recursive: true, mode: durable ? 0o700 : undefined});
  const temporary = join(directory, '.upload-' + randomUUID() + '.tmp');
  let handle, complete = false;
  try {
    handle = await open(temporary, 'wx', 0o600);
    let length = 0;
    for await (const chunk of req.iterator({destroyOnReturn: false})) {
      length += chunk.length;
      if (length > maxBytes) {
        req.resume();
        throw tooLarge();
      }
      await handle.writeFile(chunk);
    }
    if (!length) throw invalid('请选择非空文件');
    if (durable) await handle.sync();
    await handle.close();
    handle = null;
    complete = true;
    return temporary;
  } finally {
    if (handle) await handle.close();
    if (!complete) rmSync(temporary, {force: true});
  }
}

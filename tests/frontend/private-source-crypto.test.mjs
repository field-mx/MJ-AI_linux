import test from 'node:test';
import assert from 'node:assert/strict';
import {createDecipheriv, pbkdf2Sync} from 'node:crypto';
import {makeWorkZip} from '../helpers/work-zip-fixture.mjs';
import {encryptPrivateSource, decryptPrivateSource} from '../../src/modules/private-source-crypto.js';

const fixture = makeWorkZip([{name: 'private-marker.txt', data: 'Synthetic source package sample', deflate: true}]);
const password = ' 独立口令 fixture only  ';
const array = bytes => Uint8Array.from(bytes).buffer;

test('private source Web Crypto uses a random authenticated key envelope and round-trips original ZIP bytes', async () => {
  const packageBytes = array(fixture);
  const [first, second] = await Promise.all([
    encryptPrivateSource(packageBytes, password), encryptPrivateSource(packageBytes, password)
  ]);
  const encrypted = Buffer.from(await first.arrayBuffer());
  const again = Buffer.from(await second.arrayBuffer());
  assert.equal(encrypted.subarray(0, 8).toString(), 'MIJIESRC');
  assert.equal(encrypted[8], 1);
  assert.equal(encrypted.length, fixture.length + 53);
  assert.notDeepEqual(encrypted.subarray(9, 25), again.subarray(9, 25));
  assert.notDeepEqual(encrypted.subarray(25, 37), again.subarray(25, 37));
  assert.equal(encrypted.includes(Buffer.from('private-marker.txt')), false);
  assert.equal(encrypted.includes(Buffer.from(password)), false);
  assert.deepEqual(Buffer.from(await (await decryptPrivateSource(array(encrypted), password)).arrayBuffer()), fixture);
  const key = pbkdf2Sync(password, encrypted.subarray(9, 25), 600000, 32, 'sha256');
  const decoder = createDecipheriv('aes-256-gcm', key, encrypted.subarray(25, 37));
  decoder.setAAD(encrypted.subarray(0, 37));
  decoder.setAuthTag(encrypted.subarray(-16));
  assert.deepEqual(Buffer.concat([decoder.update(encrypted.subarray(37, -16)), decoder.final()]), fixture);
});

test('private source Web Crypto rejects wrong passwords, damaged envelopes and fake ZIP inputs', async () => {
  const encrypted = Buffer.from(await (await encryptPrivateSource(array(fixture), password)).arrayBuffer());
  const damagedNonce = Buffer.from(encrypted);
  damagedNonce[25] ^= 1;
  const damagedPayload = Buffer.from(encrypted);
  damagedPayload[37] ^= 1;
  const wrongVersion = Buffer.from(encrypted);
  wrongVersion[8] = 2;
  await Promise.all([
    assert.rejects(decryptPrivateSource(array(encrypted), password.trim()), /口令不正确/),
    assert.rejects(decryptPrivateSource(array(damagedNonce), password), /口令不正确/),
    assert.rejects(decryptPrivateSource(array(damagedPayload), password), /口令不正确/),
    assert.rejects(decryptPrivateSource(array(wrongVersion), password), /版本不受支持/),
    assert.rejects(decryptPrivateSource(array(encrypted.subarray(0, 50)), password), /版本不受支持/),
    assert.rejects(encryptPrivateSource(array(Buffer.from('not a zip')), password), /有效、非空/),
    assert.rejects(encryptPrivateSource(array(fixture.subarray(0, -22)), password), /有效、非空/),
    assert.rejects(encryptPrivateSource(array(fixture), 'short'), /12 至 256/)
  ]);
});

import {
  isPrivateSourceHeader, newPrivateSourceHeader, SALT_OFFSET, NONCE_OFFSET,
  PRIVATE_SOURCE_HEADER_BYTES, PRIVATE_SOURCE_TAG_BYTES, PRIVATE_SOURCE_ZIP_LIMIT,
  PRIVATE_SOURCE_MIN_BYTES, PRIVATE_SOURCE_MAX_BYTES
} from './private-source-format.js';

const ZIP_FILE = 0x04034b50;
const ZIP_ENTRY = 0x02014b50;
const ZIP_END = 0x06054b50;

function hasZipDirectory(bytes) {
  if (bytes.byteLength < 22 || bytes.byteLength > PRIVATE_SOURCE_ZIP_LIMIT) return false;
  const view = new DataView(bytes);
  if (view.getUint32(0, true) !== ZIP_FILE) return false;
  const minimum = Math.max(0, view.byteLength - 22 - 65535);
  for (let end = view.byteLength - 22; end >= minimum; end -= 1) {
    if (view.getUint32(end, true) !== ZIP_END || end + 22 + view.getUint16(end + 20, true) !== view.byteLength) continue;
    const count = view.getUint16(end + 10, true);
    const start = view.getUint32(end + 16, true);
    const size = view.getUint32(end + 12, true);
    return count > 0 && view.getUint16(end + 8, true) === count && view.getUint32(end + 4, true) === 0
      && size >= 46 && start + size === end && view.getUint32(start, true) === ZIP_ENTRY;
  }
  return false;
}

async function packageKey(password, header, usage) {
  const encoded = new TextEncoder().encode(password);
  const material = await crypto.subtle.importKey('raw', encoded, 'PBKDF2', false, ['deriveKey'])
    .finally(() => encoded.fill(0));
  return crypto.subtle.deriveKey({
    name: 'PBKDF2', hash: 'SHA-256', iterations: 600000,
    salt: header.subarray(SALT_OFFSET, NONCE_OFFSET)
  }, material, {name: 'AES-GCM', length: 256}, false, [usage]);
}

function encryptionParams(header) {
  return {
    name: 'AES-GCM', iv: header.subarray(NONCE_OFFSET),
    additionalData: header, tagLength: PRIVATE_SOURCE_TAG_BYTES * 8
  };
}

export function validPrivateSourcePassword(password) {
  const length = Array.from(password).length;
  return length >= 12 && length <= 256 && Boolean(password.trim());
}

export async function encryptPrivateSource(zip, password) {
  if (!validPrivateSourcePassword(password)) throw new Error('请输入 12 至 256 个字符的独立加密口令。');
  if (zip.byteLength > PRIVATE_SOURCE_ZIP_LIMIT) throw new Error('ZIP 源包不能超过 50 MiB。');
  if (!hasZipDirectory(zip)) throw new Error('请选择有效、非空的 ZIP 源包。');
  const header = newPrivateSourceHeader();
  const key = await packageKey(password, header, 'encrypt');
  const ciphertext = await crypto.subtle.encrypt(encryptionParams(header), key, zip);
  return new Blob([header, ciphertext], {type: 'application/octet-stream'});
}

export async function decryptPrivateSource(envelope, password) {
  const header = new Uint8Array(envelope, 0, Math.min(envelope.byteLength, PRIVATE_SOURCE_HEADER_BYTES));
  if (envelope.byteLength < PRIVATE_SOURCE_MIN_BYTES || envelope.byteLength > PRIVATE_SOURCE_MAX_BYTES
      || !isPrivateSourceHeader(header)) {
    throw new Error('无法解密。密文包已损坏或版本不受支持。');
  }
  const key = await packageKey(password, header, 'decrypt');
  let zip;
  try {
    zip = await crypto.subtle.decrypt(encryptionParams(header), key,
      new Uint8Array(envelope, PRIVATE_SOURCE_HEADER_BYTES));
  } catch {
    throw new Error('无法解密。口令不正确或密文包已损坏。');
  }
  if (!hasZipDirectory(zip)) throw new Error('已解密的数据无法识别为 ZIP 源包。');
  return new Blob([zip], {type: 'application/zip'});
}

const signature = Uint8Array.of(77, 73, 74, 73, 69, 83, 82, 67, 1); // MIJIESRC, version 1
export const SALT_OFFSET = signature.length;
export const NONCE_OFFSET = SALT_OFFSET + 16;
export const PRIVATE_SOURCE_HEADER_BYTES = NONCE_OFFSET + 12;
export const PRIVATE_SOURCE_TAG_BYTES = 16;
export const PRIVATE_SOURCE_ZIP_LIMIT = 50 * 1024 * 1024;
export const PRIVATE_SOURCE_MAX_BYTES = PRIVATE_SOURCE_HEADER_BYTES + PRIVATE_SOURCE_ZIP_LIMIT + PRIVATE_SOURCE_TAG_BYTES;
export const PRIVATE_SOURCE_MIN_BYTES = PRIVATE_SOURCE_HEADER_BYTES + 22 + PRIVATE_SOURCE_TAG_BYTES;

export function newPrivateSourceHeader() {
  const header = new Uint8Array(PRIVATE_SOURCE_HEADER_BYTES);
  header.set(signature);
  crypto.getRandomValues(header.subarray(SALT_OFFSET));
  return header;
}

export function isPrivateSourceHeader(header) {
  return header.length === PRIVATE_SOURCE_HEADER_BYTES && signature.every((value, offset) => header[offset] === value);
}

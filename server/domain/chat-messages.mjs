import {createHash} from 'node:crypto';

// Older clients may omit an intent id. A supplied id belongs to one sender in
// one room, and must never be reused with a different (including encrypted) body.
export function messageIntent(body, message) {
  if (body.clientRequestId === undefined) return {};
  if (typeof body.clientRequestId !== 'string' || !/^[\w-]{1,100}$/.test(body.clientRequestId)) {
    throw Object.assign(new Error('消息发送标识无效'), {status: 400});
  }
  const {id, createdAt, ...content} = message;
  if (message.kind === 'image') {
    const {originalFile, archiveFile, originalExpiresAt, archivedAt, ...image} = message.image;
    content.image = {...image, originalBase64: body.image.originalBase64,
      archiveBase64: body.image.archiveBase64};
  }
  return {clientRequestId: body.clientRequestId,
    requestFingerprint: createHash('sha256').update(JSON.stringify(content)).digest('hex')};
}

export function commitChatMessage(store, message, intent = {}) {
  if (intent.clientRequestId) {
    const old = store.messages.find(row => row.senderId === message.senderId
      && row.roomId === message.roomId && row.clientRequestId === intent.clientRequestId);
    if (old) {
      if (old.requestFingerprint !== intent.requestFingerprint) {
        throw Object.assign(new Error('同一发送标识对应的消息已改变，请重新发送'), {status: 409});
      }
      return old;
    }
  }
  Object.assign(message, intent);
  store.messages.push(message);
  return message;
}

import {clientId} from './client-id.js';

export async function prepareMessageIntent(intents, key, text, createPayload, isCurrent = () => true) {
  const previous = intents.get(key);
  if (previous?.text === text) return previous;
  // Retain the actual ciphertext/IV too: encrypting again creates a different
  // request even when the user retries the same visible message.
  const intent = {text, payload: {...await createPayload(), clientRequestId: clientId()}};
  if (isCurrent()) intents.set(key, intent);
  return intent;
}

export function finishMessageIntent(intents, key, intent) {
  if (intents.get(key) === intent) intents.delete(key);
}

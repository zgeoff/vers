import { hmac } from '@noble/hashes/hmac.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { hexToBytes, utf8ToBytes } from '@noble/hashes/utils.js';

export function buildRoll(key: Uint8Array | string, message: string): Uint8Array {
  if (typeof key === 'string') {
    if (!/^[0-9a-f]{32}$/u.test(key)) {
      throw new TypeError('Invalid seed');
    }

    return hmac(sha256, hexToBytes(key), utf8ToBytes(message));
  }

  if (key.length !== 32) {
    throw new TypeError('Expected a 32-byte key');
  }

  return hmac(sha256, key, utf8ToBytes(message));
}

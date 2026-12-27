import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { utf8ToBytes } from '@noble/hashes/utils.js';

export function deriveKey(key: Uint8Array, info: string): Uint8Array {
  if (key.length !== 32) {
    throw new TypeError('Expected a 32-byte key');
  }

  return hkdf(sha256, key, undefined, utf8ToBytes(info), 32);
}

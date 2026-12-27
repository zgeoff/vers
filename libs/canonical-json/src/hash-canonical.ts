import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import { stringifyCanonical } from './stringify-canonical';
import type { Json } from './types';

export function hashCanonical(kind: string, value: Json): string {
  if (typeof kind !== 'string' || /[\uD800-\uDFFF]/u.test(kind)) {
    throw new TypeError('Invalid hash domain');
  }

  const message = `vers/${kind}/v1|${stringifyCanonical(value)}`;

  return bytesToHex(sha256(utf8ToBytes(message)));
}

import { bytesToHex } from '@noble/hashes/utils.js';

export function pickSeed(digest: Uint8Array): string {
  const first = digest.subarray(0, 16);
  const seed = first.some((byte) => byte !== 0) ? first : digest.subarray(16);

  return bytesToHex(seed);
}

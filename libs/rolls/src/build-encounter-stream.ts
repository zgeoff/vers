import { hexToBytes } from '@noble/hashes/utils.js';
import { buildStream } from './build-stream';
import type { RollStream } from './types';

export function buildEncounterStream(seed: string): RollStream {
  if (!/^[0-9a-f]{32}$/u.test(seed)) {
    throw new TypeError('Invalid fight seed');
  }

  return buildStream(hexToBytes(seed), 'encounter');
}

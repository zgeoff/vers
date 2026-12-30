import { buildStream } from './build-stream';
import type { RollStream } from './types';

export function buildRollStream(seed: Uint8Array): RollStream {
  if (seed.length !== 32) {
    throw new TypeError('Expected a 32-byte roll');
  }

  return buildStream(seed, 'vers/roll-stream/position/v1');
}

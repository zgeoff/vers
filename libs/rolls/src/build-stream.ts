import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { utf8ToBytes } from '@noble/hashes/utils.js';
import { getSpan } from './get-span';
import type { RollStream } from './types';

export function buildStream(seed: Uint8Array, domain: string): RollStream {
  const key = Uint8Array.from(seed);

  let block = new DataView(new ArrayBuffer(0));

  let index = 0;
  let cursor = 0;

  const nextByte = (): number => {
    if (cursor === block.byteLength) {
      const info = utf8ToBytes(`${domain}|${index}`);
      const bytes = hkdf(sha256, key, undefined, info, 32);

      block = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);

      index++;
      cursor = 0;
    }

    return block.getUint8(cursor++);
  };

  const rollRange = (min: number, max: number): number => {
    const span = getSpan(min, max);

    if (span > 2 ** 32) {
      throw new RangeError('Invalid roll range');
    }

    if (span === 1) {
      return min;
    }

    let capacity = 256;

    while (capacity < span) {
      capacity *= 256;
    }

    const limit = capacity - (capacity % span);

    for (;;) {
      let draw = 0;

      for (let scale = 1; scale < capacity; scale *= 256) {
        draw = draw * 256 + nextByte();
      }

      if (draw < limit) {
        return min + (draw % span);
      }
    }
  };

  return { rollRange };
}

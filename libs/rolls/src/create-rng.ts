import { hexToBytes } from '@noble/hashes/utils.js';
import { getSpan } from './get-span';

export function createRNG(state: string) {
  if (!/^[0-9a-f]{32}$/u.test(state) || state === '0'.repeat(32)) {
    throw new TypeError('Invalid RNG state');
  }

  const bytes = hexToBytes(state);

  const words = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);

  let leftHigh = words.getInt32(0);
  let leftLow = words.getInt32(4);
  let rightHigh = words.getInt32(8);
  let rightLow = words.getInt32(12);

  const nextWord = (): number => {
    const sum = ((leftLow + rightLow) ^ 0x80000000) >>> 0;
    const high = leftHigh ^ rightHigh;
    const low = leftLow ^ rightLow;
    const rotatedHigh = (leftHigh << 24) | (leftLow >>> 8);
    const rotatedLow = (leftLow << 24) | (leftHigh >>> 8);

    leftHigh = rotatedHigh ^ high ^ (high << 16) ^ (low >>> 16);
    leftLow = rotatedLow ^ low ^ (low << 16);
    rightHigh = (low << 5) | (high >>> 27);
    rightLow = (high << 5) | (low >>> 27);

    return sum;
  };

  const drawBelow = (span: number): number => {
    const limit = 2 ** 32 - (2 ** 32 % span);
    let draw = nextWord();

    while (draw >= limit) {
      draw = nextWord();
    }

    return draw % span;
  };

  const getInt = (min: number, max: number): number => {
    const span = getSpan(min, max);

    if (span <= 2 ** 32) {
      return min + drawBelow(span);
    }

    // The legacy sampler draws the high word first, including when the width is a multiple of 2^32.
    const width = BigInt(max) - BigInt(min) + 1n;
    const high = Number(width / 0x100000000n);
    const low = Number(width % 0x100000000n);

    for (;;) {
      const upper = drawBelow(high + 1);
      const lower = nextWord();

      if (upper < high || lower < low) {
        return upper * 2 ** 32 + lower + min;
      }
    }
  };

  const getState = (): string =>
    [leftHigh, leftLow, rightHigh, rightLow]
      .map((word) => (word >>> 0).toString(16).padStart(8, '0'))
      .join('');

  return { getInt, getState };
}

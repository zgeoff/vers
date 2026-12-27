import { expect, test } from 'bun:test';
import { buildRollStream } from './index';

test('it takes a copy of the seed and continues into a second block in big-endian order', () => {
  const seed = new Uint8Array(32);

  const stream = buildRollStream(seed);

  seed.fill(1);

  expect(Array.from({ length: 10 }, () => stream.rollRange(0, 4_294_967_295))).toStrictEqual([
    1_391_202_154, 1_591_435_168, 985_810_504, 4_137_069_110, 2_039_829_846, 1_000_826_724,
    1_421_669_269, 3_564_672_703, 3_644_692_106, 2_111_781_034,
  ]);
});

test('it rejects a partial roll digest', () => {
  expect(() => buildRollStream(new Uint8Array(16))).toThrow();
});

test('it consumes no bytes for a single possible drop amount', () => {
  const stream = buildRollStream(new Uint8Array(32));

  expect([stream.rollRange(5, 5), stream.rollRange(0, 255)]).toStrictEqual([5, 82]);
});

test.each([
  [0, 2 ** 32],
  [1, 0],
  [0, 1.5],
  [NaN, 1],
])('it rejects an invalid span from %p to %p', (min, max) => {
  expect(() => buildRollStream(new Uint8Array(32)).rollRange(min, max)).toThrow();
});

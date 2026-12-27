import { expect, test } from 'bun:test';
import { buildEncounterStream } from './index';

test('it follows the encounter stream across a block boundary', () => {
  const rolls = buildEncounterStream('0'.repeat(32));

  expect(Array.from({ length: 10 }, () => rolls.rollRange(0, 4_294_967_295))).toStrictEqual([
    3_681_050_938, 2_026_859_274, 906_514_928, 488_453_968, 1_541_612_067, 359_493_086,
    4_022_757_181, 2_128_076_237, 593_524_898, 526_141_905,
  ]);
});

test.each(['0'.repeat(30), 'A'.repeat(32), '0'.repeat(64)])(
  'it refuses a malformed fight seed %s',
  (seed) => {
    expect(() => buildEncounterStream(seed)).toThrow();
  },
);

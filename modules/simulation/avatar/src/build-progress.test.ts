import { expect, test } from 'bun:test';
import { buildProgress } from './build-progress';

test('it counts progress beyond the storage cap before rounding the defeat loss', () => {
  const progress = buildProgress(999_999_999_995, 10);

  expect(progress).toStrictEqual({ total: 1_000_000_000_005, level: 100_001, intoLevel: 5 });
  expect(Math.round(progress.intoLevel / 10)).toBe(1);
});

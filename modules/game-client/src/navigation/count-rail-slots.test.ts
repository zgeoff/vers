import { expect, test } from 'bun:test';
import { countRailSlots } from './count-rail-slots';

test.each([
  { width: 1440, height: 900, slots: 14 },
  { width: 1280, height: 720, slots: 11 },
  { width: 768, height: 1024, slots: 16 },
  { width: 390, height: 844, slots: 7 },
  { width: 360, height: 640, slots: 6 },
  { width: 844, height: 200, slots: 4 },
])('it gives a window of $width by $height room for $slots buttons', (row) => {
  expect(countRailSlots({ width: row.width, height: row.height })).toBe(row.slots);
});

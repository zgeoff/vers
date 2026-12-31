import { expect, test } from 'bun:test';
import { buildRollStream, pickWeighted } from './index';

function setupTest() {
  return { rolls: buildRollStream(Uint8Array.from({ length: 32 }, (_, index) => index)) };
}

test.each([
  [0, 'common'],
  [69, 'common'],
  [70, 'magic'],
  [94, 'magic'],
  [95, 'rare'],
  [99, 'rare'],
])('it lands a roll of %i on %s when the weights are 70, 25 and 5', (roll, name) => {
  const picked = pickWeighted({ rollRange: () => roll }, [
    { value: 'common', weight: 70 },
    { value: 'magic', weight: 25 },
    { value: 'rare', weight: 5 },
  ]);

  expect(picked).toBe(name);
});

test('it draws from the whole weight, and draws nothing for a single weight of 1', () => {
  const spans: Array<[number, number]> = [];

  const rolls = {
    rollRange: (least: number, most: number) => {
      spans.push([least, most]);

      return least;
    },
  };

  pickWeighted(rolls, [
    { value: 'a', weight: 3 },
    { value: 'b', weight: 1 },
  ]);

  pickWeighted(rolls, [{ value: 'a', weight: 1 }]);

  expect(spans).toStrictEqual([
    [0, 3],
    [0, 0],
  ]);
});

test('it refuses a pick from nothing', () => {
  expect(() => pickWeighted(setupTest().rolls, [])).toThrow();
});

test.each([0, 1.5, -1])('it refuses a weight of %p', (weight) => {
  expect(() => pickWeighted(setupTest().rolls, [{ value: 'a', weight }])).toThrow();
});

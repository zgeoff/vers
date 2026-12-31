import { expect, test } from 'bun:test';
import { collectNumbers } from './collect-numbers';
import { replaceNumber } from './replace-number';

test('it names a member of a list by its ID, and by its place when two share one', () => {
  const numbers = collectNumbers({
    enemies: [
      { id: 'wolf', life: 1 },
      { id: 'bear', life: 2 },
      { id: 'bear', life: 3 },
    ],
  });

  expect(numbers).toStrictEqual([
    { path: 'enemies.wolf.life', value: 1 },
    { path: 'enemies.1.life', value: 2 },
    { path: 'enemies.2.life', value: 3 },
  ]);
});

test('it gives each number a path of its own when an ID is the place of another member', () => {
  const document = {
    enemies: [
      { id: 'wolf', life: 1 },
      { id: 'wolf', life: 2 },
      { id: '0', life: 3 },
    ],
  };

  const paths = collectNumbers(document).map((entry) => entry.path);
  const replaced = replaceNumber(document, 'enemies.2.life', 9);

  expect(paths).toStrictEqual(['enemies.0.life', 'enemies.1.life', 'enemies.2.life']);

  expect(replaced).toStrictEqual({
    enemies: [
      { id: 'wolf', life: 1 },
      { id: 'wolf', life: 2 },
      { id: '0', life: 9 },
    ],
  });
});

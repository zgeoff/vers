import { expect, test } from 'bun:test';
import { collectMarks } from './collect-marks';

test('it names each mark that the avatar has and a drop needs, in order of name', () => {
  const marks = collectMarks(
    [
      {
        drops: [
          {
            enemy: 'wolf',
            gives: [
              { kind: 'count', name: 'head', needs: 'wolf-hunt', chance: 1, least: 1, most: 1 },
            ],
          },
          {
            enemy: 'bear',
            gives: [
              { kind: 'count', name: 'paw', needs: 'bear-hunt', chance: 1, least: 1, most: 1 },
            ],
          },
        ],
      },
    ],
    [
      { name: 'wolf-hunt', amount: 1, grantID: 'first' },
      { name: 'gold', amount: 5, grantID: 'second' },
      { name: 'bear-hunt', amount: 1, grantID: 'third' },
    ],
  );

  expect(marks).toStrictEqual([
    { name: 'bear-hunt', grantID: 'third' },
    { name: 'wolf-hunt', grantID: 'first' },
  ]);
});

test('it names a mark that only an older version still needs', () => {
  const marks = collectMarks(
    [
      { drops: [] },
      {
        drops: [
          {
            enemy: 'wolf',
            gives: [
              { kind: 'count', name: 'head', needs: 'wolf-hunt', chance: 1, least: 1, most: 1 },
            ],
          },
        ],
      },
    ],
    [{ name: 'wolf-hunt', amount: 1, grantID: 'first' }],
  );

  expect(marks).toStrictEqual([{ name: 'wolf-hunt', grantID: 'first' }]);
});

test('it names nothing that no drop needs', () => {
  const marks = collectMarks(
    [
      {
        drops: [
          {
            enemy: 'wolf',
            gives: [{ kind: 'count', name: 'claw', needs: null, chance: 1, least: 1, most: 2 }],
          },
        ],
      },
    ],
    [{ name: 'claw', amount: 2, grantID: 'first' }],
  );

  expect(marks).toStrictEqual([]);
});

import { expect, test } from 'bun:test';
import { collectChanges } from './collect-changes';

test('it lists the numbers that changed, came and went', () => {
  const live = {
    wolves: [
      { id: 'wolf', baseLife: 10, baseXP: 5 },
      { id: 'old', baseLife: 3 },
    ],
  };

  const draft = {
    wolves: [
      { id: 'wolf', baseLife: 12, baseXP: 5 },
      { id: 'new', baseLife: 4 },
    ],
  };

  expect(collectChanges(live, draft)).toStrictEqual([
    { path: 'wolves.wolf.baseLife', name: 'Wolves › Wolf › Base life', live: 10, draft: 12 },
    { path: 'wolves.new.baseLife', name: 'Wolves › New › Base life', live: null, draft: 4 },
    { path: 'wolves.old.baseLife', name: 'Wolves › Old › Base life', live: 3, draft: null },
  ]);
});

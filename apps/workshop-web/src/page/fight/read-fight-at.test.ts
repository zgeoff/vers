import { expect, test } from 'bun:test';
import type { ExplainAnswer } from '@vers/workshop-contract';
import { readFightAt } from './read-fight-at';

function setupTest() {
  const answer: Pick<ExplainAnswer, 'arrivals' | 'moments'> = {
    arrivals: [
      { group: 0, atSeconds: 0, lifeLeft: 100 },
      { group: 1, atSeconds: 4, lifeLeft: 90 },
    ],
    moments: [
      { kind: 'enemies-arrived', atSeconds: 0, group: 0 },
      {
        kind: 'hit-finished',
        atSeconds: 1,
        hit: { by: 'avatar-0', to: 'group-0-enemy-0', id: 0, skill: 'strike', damage: 12 },
        lost: { points: 12, left: 18 },
      },
      {
        kind: 'hit-finished',
        atSeconds: 1,
        hit: { by: 'group-0-enemy-1', to: 'avatar-0', id: 1, skill: 'bite', damage: 10 },
        lost: { points: 10, left: 90 },
      },
      { kind: 'died', atSeconds: 3, who: 'group-0-enemy-0', by: 'avatar-0' },
      { kind: 'enemies-arrived', atSeconds: 4, group: 1 },
      { kind: 'skill-used', atSeconds: 5, by: 'group-1-enemy-0', skill: 'bite' },
    ],
  };

  return { answer };
}

test('it shows everyone at full life before the first hit', () => {
  const ctx = setupTest();

  expect(readFightAt(ctx.answer, 1)).toStrictEqual({
    avatar: { id: 'avatar-0', name: 'Avatar', life: 100, maxLife: 100 },
    enemies: [
      { id: 'group-0-enemy-0', name: 'Enemy 1.1', life: 30, maxLife: 30 },
      { id: 'group-0-enemy-1', name: 'Enemy 1.2', life: null, maxLife: null },
    ],
  });
});

test('it stops between two hits that share a time', () => {
  const ctx = setupTest();

  expect(readFightAt(ctx.answer, 2)).toStrictEqual({
    avatar: { id: 'avatar-0', name: 'Avatar', life: 100, maxLife: 100 },
    enemies: [
      { id: 'group-0-enemy-0', name: 'Enemy 1.1', life: 18, maxLife: 30 },
      { id: 'group-0-enemy-1', name: 'Enemy 1.2', life: null, maxLife: null },
    ],
  });
});

test('it keeps a dead enemy on the screen until the next group arrives', () => {
  const ctx = setupTest();

  expect(readFightAt(ctx.answer, 4)).toStrictEqual({
    avatar: { id: 'avatar-0', name: 'Avatar', life: 90, maxLife: 100 },
    enemies: [
      { id: 'group-0-enemy-0', name: 'Enemy 1.1', life: 0, maxLife: 30 },
      { id: 'group-0-enemy-1', name: 'Enemy 1.2', life: null, maxLife: null },
    ],
  });
});

test('it shows the enemies that arrived before the first moment of a long fight', () => {
  const ctx = setupTest();
  const moments = ctx.answer.moments.slice(-1);

  expect(readFightAt({ arrivals: ctx.answer.arrivals, moments }, 0)).toStrictEqual({
    avatar: { id: 'avatar-0', name: 'Avatar', life: 100, maxLife: 100 },
    enemies: [{ id: 'group-1-enemy-0', name: 'Enemy 2.1', life: null, maxLife: null }],
  });
});

test('it shows the living of an earlier group beside the group that arrived last', () => {
  const ctx = setupTest();

  expect(readFightAt(ctx.answer, 6)).toStrictEqual({
    avatar: { id: 'avatar-0', name: 'Avatar', life: 90, maxLife: 100 },
    enemies: [
      { id: 'group-0-enemy-1', name: 'Enemy 1.2', life: null, maxLife: null },
      { id: 'group-1-enemy-0', name: 'Enemy 2.1', life: null, maxLife: null },
    ],
  });
});

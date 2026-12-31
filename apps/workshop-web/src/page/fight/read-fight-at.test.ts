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
        atSeconds: 2,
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

  expect(readFightAt(ctx.answer, 0)).toStrictEqual({
    avatar: { id: 'avatar-0', name: 'Avatar', life: 100, maxLife: 100 },
    enemies: [
      { id: 'group-0-enemy-0', name: 'Enemy 1', life: 30, maxLife: 30 },
      { id: 'group-0-enemy-1', name: 'Enemy 2', life: null, maxLife: null },
    ],
    group: 0,
    count: 1,
  });
});

test('it counts every hit and death up to the second asked for', () => {
  const ctx = setupTest();

  expect(readFightAt(ctx.answer, 3)).toStrictEqual({
    avatar: { id: 'avatar-0', name: 'Avatar', life: 90, maxLife: 100 },
    enemies: [
      { id: 'group-0-enemy-0', name: 'Enemy 1', life: 0, maxLife: 30 },
      { id: 'group-0-enemy-1', name: 'Enemy 2', life: null, maxLife: null },
    ],
    group: 0,
    count: 4,
  });
});

test('it shows only the group that has arrived last', () => {
  const ctx = setupTest();

  expect(readFightAt(ctx.answer, 9)).toStrictEqual({
    avatar: { id: 'avatar-0', name: 'Avatar', life: 90, maxLife: 100 },
    enemies: [{ id: 'group-1-enemy-0', name: 'Enemy 1', life: null, maxLife: null }],
    group: 1,
    count: 6,
  });
});

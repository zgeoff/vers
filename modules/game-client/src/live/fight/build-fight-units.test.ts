import { expect, test } from 'bun:test';
import { buildMockFrame } from '../../test-utils/build-mock-frame';
import { buildFightUnits } from './build-fight-units';

test('it names the avatar by its own name and each enemy by its title, with the swing each is in', () => {
  const units = buildFightUnits({
    fighters: buildMockFrame().frame.fighters,
    avatarName: 'Sage',
    titles: [{ kind: 'enemy', name: 'wolf', title: 'Wolf' }],
    swings: new Map([['avatar-0', { readyAtMs: 1500, intervalMs: 1250 }]]),
    hits: [
      {
        id: 'hit',
        stageID: '0_0:0:0',
        atMs: 1000,
        to: 'group-0-enemy-0',
        lostMilli: 10_000,
        lane: 3,
      },
    ],
  });

  expect(units).toStrictEqual({
    avatar: {
      id: 'avatar-0',
      name: 'Sage',
      level: 1,
      life: 200,
      maxLife: 200,
      isAlive: true,
      attackSpeed: 0.8,
      lastAttackTime: 250,
      hits: [],
    },
    enemies: [
      {
        id: 'group-0-enemy-0',
        name: 'Wolf',
        level: 1,
        life: 30,
        maxLife: 40,
        isAlive: true,
        attackSpeed: 0,
        lastAttackTime: 0,
        hits: [{ id: 'hit', amount: 10, lane: 3 }],
      },
    ],
  });
});

test('it falls back to the name in the rules for an enemy with no title here', () => {
  const units = buildFightUnits({
    fighters: buildMockFrame().frame.fighters,
    avatarName: 'Sage',
    titles: [],
    swings: new Map(),
    hits: [],
  });

  expect(units.enemies.map((enemy) => enemy.name)).toStrictEqual(['wolf']);
});

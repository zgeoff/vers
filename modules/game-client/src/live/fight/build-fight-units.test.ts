import { expect, test } from 'bun:test';
import { buildMockFighter } from '../../test-utils/build-mock-fighter';
import { buildMockFrame } from '../../test-utils/build-mock-frame';
import { buildFightUnits } from './build-fight-units';

test('it names the avatar, its skill, each enemy and each effect by its title, with the swing each is in', () => {
  const units = buildFightUnits({
    fighters: [
      buildMockFighter(),
      buildMockFighter({
        id: 'group-0-enemy-0',
        kind: 'wolf',
        lifeMilli: 30_000,
        maxLifeMilli: 40_000,
        effects: [{ id: 'burning', wakesAtMs: 1200 }],
      }),
    ],
    avatarName: 'Sage',
    titles: [{ kind: 'enemy', name: 'wolf', title: 'Wolf' }],
    skills: [
      { skillID: 'weapon', title: 'Swing', leastMilli: 1, mostMilli: 2, attackMs: 1250 },
      { skillID: 'heavy', title: 'Heavy swing', leastMilli: 1, mostMilli: 2, attackMs: 2500 },
    ],
    effects: [
      { effectID: 'burning', title: 'Burning', kind: 'debuff' },
      { effectID: 'shielded', title: 'Shielded', kind: 'buff' },
    ],
    swings: new Map([['avatar-0', { readyAtMs: 1500, intervalMs: 1250 }]]),
    hits: [
      {
        id: 'hit',
        stageID: '0_0:0:0',
        atMs: 1000,
        to: 'group-0-enemy-0',
        effect: null,
        lostMilli: 10_000,
        lane: 3,
      },
      {
        id: 'tick',
        stageID: '0_0:0:0',
        atMs: 1000,
        to: 'group-0-enemy-0',
        effect: 'burning',
        lostMilli: 2000,
        lane: 4,
      },
    ],
  });

  expect(units).toStrictEqual({
    avatar: {
      id: 'avatar-0',
      name: 'Sage',
      attackName: 'Swing',
      level: 1,
      life: 200,
      maxLife: 200,
      isAlive: true,
      attackSpeed: 0.8,
      lastAttackTime: 250,
      effects: [],
      hits: [],
    },
    enemies: [
      {
        id: 'group-0-enemy-0',
        name: 'Wolf',
        attackName: 'Attack',
        level: 1,
        life: 30,
        maxLife: 40,
        isAlive: true,
        attackSpeed: 0,
        lastAttackTime: 0,
        effects: [{ id: 'burning', title: 'Burning', kind: 'debuff' }],
        hits: [
          { id: 'hit', amount: 10, isSmall: false, lane: 3 },
          { id: 'tick', amount: 2, isSmall: true, lane: 4 },
        ],
      },
    ],
  });
});

test('it falls back to the names in the rules for an enemy and a skill with no title here', () => {
  const units = buildFightUnits({
    fighters: buildMockFrame().frame.fighters,
    avatarName: 'Sage',
    titles: [],
    skills: [],
    effects: [],
    swings: new Map(),
    hits: [],
  });

  expect({
    skill: units.avatar?.attackName,
    enemies: units.enemies.map((enemy) => enemy.name),
  }).toStrictEqual({ skill: 'weapon', enemies: ['wolf'] });
});

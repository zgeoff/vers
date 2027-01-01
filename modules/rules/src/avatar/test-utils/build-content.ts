import type { ContentDocument } from '../types';

export function buildContent(): ContentDocument {
  return {
    contentVersion: '1',
    activities: [
      {
        id: 'map-fight',
        title: 'Clear the waves',
        startCostMs: 5000,
        maximumMs: 1_800_000,
        encounter: {
          kind: 'waves',
          waveCountMin: 2,
          waveCountMax: 2,
          waveSizeMin: 1,
          waveSizeMax: 1,
        },
      },
    ],
    encounter: {
      contentVersion: '1',
      archetypes: [
        {
          id: 'wolf',
          name: 'Wolf',
          baseLevel: 1,
          baseLife: 15,
          baseXP: 10,
          lines: [],
          skills: [{ id: 'weapon', leastMilli: 10_000, mostMilli: 10_000, attackMs: 1000 }],
        },
      ],
      pools: [{ id: 'woods', entries: [{ archetypeID: 'wolf', weight: 1 }] }],
      tuning: { growthPercent: 100 },
    },
    avatar: { lines: [{ stat: 'fight/life', amount: 200_000, perLevel: 20_000 }] },
    stats: [
      { name: 'fight/damage', title: 'damage', unit: 'points' },
      { name: 'fight/life', title: 'life', unit: 'points' },
    ],
    effects: [],
    items: {
      rarities: [{ name: 'common', title: 'Common', weight: 70, least: 0, most: 0 }],
      bases: [
        {
          name: 'rusty-sword',
          title: 'Sword',
          class: 'sword',
          slots: 2,
          lines: [{ stat: 'fight/damage', amount: 2000 }],
        },
        { name: 'vest', title: 'Vest', class: 'vest', slots: 1, lines: [] },
      ],
      affixes: [
        {
          name: 'sturdy',
          title: 'Sturdy',
          group: 'life',
          weight: 1,
          fits: ['sword'],
          line: { stat: 'fight/life', least: 0, most: 1 },
        },
      ],
      crafts: [],
    },
    gear: {
      slots: [
        {
          id: 'weapon',
          title: 'Weapon',
          takes: ['sword'],
          emptyLines: [{ stat: 'fight/damage', amount: 1000 }],
        },
        { id: 'body-armour', title: 'Body armour', takes: ['vest'], emptyLines: [] },
      ],
      skills: [
        { id: 'weapon', title: 'Swing', leastMilli: 14_000, mostMilli: 14_000, attackMs: 1250 },
      ],
    },
    counted: [{ name: 'wolf-claw', title: 'Claw', trades: true, most: 1_000_000 }],
    drops: [
      {
        enemy: 'wolf',
        gives: [{ kind: 'count', name: 'wolf-claw', needs: null, least: 1, most: 2, chance: 1 }],
      },
    ],
  };
}

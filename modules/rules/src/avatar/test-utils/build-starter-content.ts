import type { ContentDocument } from '../types';

export function buildStarterContent(): ContentDocument {
  return {
    contentVersion: '1',
    encounter: {
      contentVersion: '1',
      archetypes: [
        {
          id: 'wolf',
          name: 'Wolf',
          baseLevel: 1,
          baseLife: 30,
          baseXP: 10,
          lines: [],
          skills: [{ id: 'weapon', leastMilli: 10_000, mostMilli: 10_000, attackMs: 1000 }],
        },
      ],
      pools: [{ id: 'woods', entries: [{ archetypeID: 'wolf', weight: 1 }] }],
      tuning: {
        waveCountMin: 1,
        waveCountMax: 1,
        waveSizeMin: 1,
        waveSizeMax: 1,
        growthPercent: 100,
      },
    },
    avatar: { lines: [{ stat: 'fight/life', amount: 200_000, perLevel: 20_000 }] },
    activities: [],
    stats: [
      { name: 'fight/damage', title: 'damage', unit: 'points' },
      { name: 'fight/life', title: 'life', unit: 'points' },
    ],
    items: { rarities: [], bases: [], affixes: [], crafts: [] },
    gear: {
      slots: [
        {
          id: 'weapon',
          title: 'Weapon',
          takes: ['sword'],
          emptyLines: [{ stat: 'fight/damage', amount: 1000 }],
        },
        { id: 'body-armour', title: 'Body armour', takes: ['body-armour'], emptyLines: [] },
      ],
      skills: [
        { id: 'weapon', title: 'Swing', leastMilli: 14_000, mostMilli: 14_000, attackMs: 1250 },
        {
          id: 'heavy-swing',
          title: 'Heavy swing',
          leastMilli: 30_000,
          mostMilli: 30_000,
          attackMs: 2500,
        },
      ],
    },
    counted: [],
    drops: [],
  };
}

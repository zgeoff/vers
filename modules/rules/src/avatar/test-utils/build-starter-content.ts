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
          skills: [{ id: 'weapon', damageMilli: 10_000, attackMs: 1000 }],
        },
      ],
      pools: [{ id: 'woods', entries: [{ archetypeID: 'wolf', weight: 1 }] }],
      tuning: {
        waveCountMin: 1,
        waveCountMax: 1,
        waveSizeMin: 1,
        waveSizeMax: 1,
        difficultyScalingFactor: 1,
      },
    },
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
        { id: 'weapon', title: 'Swing', damageMilli: 14_000, attackMs: 1250 },
        { id: 'heavy-swing', title: 'Heavy swing', damageMilli: 30_000, attackMs: 2500 },
      ],
    },
    counted: [],
    drops: [],
  };
}

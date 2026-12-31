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
    items: { rarities: [], bases: [], affixes: [], crafts: [] },
    gear: {
      slots: [
        { class: 'sword', slot: 'weapon' },
        { class: 'body-armour', slot: 'body-armour' },
      ],
      startingWeapon: [{ stat: 'fight/damage', amount: 1000 }],
      skills: [
        { id: 'weapon', title: 'Swing', damageMilli: 14_000, attackMs: 1250 },
        { id: 'heavy-swing', title: 'Heavy swing', damageMilli: 30_000, attackMs: 2500 },
      ],
    },
    counted: [],
    drops: [],
  };
}

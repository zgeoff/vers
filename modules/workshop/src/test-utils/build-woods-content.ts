import startingContent from '@vers/play/starting-content.json';

// The starting content with fight numbers of its own, so that no test follows a change of the real
// ones. A new avatar loses about 3 of 10 of these fights, and each one is short.
export function buildWoodsContent() {
  const encounter = startingContent.encounter;

  return {
    ...startingContent,
    avatar: { lines: [{ stat: 'fight/life', amount: 200_000, perLevel: 20_000 }] },
    encounter: {
      ...encounter,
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
      tuning: { growthPercent: 100 },
    },
    activities: startingContent.activities.map((activity) =>
      activity.encounter.kind === 'waves'
        ? {
            ...activity,
            encounter: {
              ...activity.encounter,
              waveCountMin: 1,
              waveCountMax: 5,
              waveSizeMin: 1,
              waveSizeMax: 4,
            },
          }
        : activity,
    ),
    gear: {
      slots: startingContent.gear.slots.map((slot) => ({
        id: slot.id,
        title: slot.title,
        takes: slot.takes,
        emptyLines: slot.id === 'weapon' ? [{ stat: 'fight/damage', amount: 1000 }] : [],
      })),
      skills: [
        { id: 'weapon', title: 'Swing', leastMilli: 14_000, mostMilli: 14_000, attackMs: 1250 },
      ],
    },
  };
}

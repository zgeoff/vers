import type { SoloExample } from '@vers/feature';

export const examples: ReadonlyArray<SoloExample> = [
  {
    name: 'Sharpen the first drop',
    steps: [
      { kind: 'fight', activityID: 'map-fight', nodeID: '0_0' },
      { kind: 'call', feature: 'crafting', name: 'listOffers', sent: { afterID: null } },
      {
        kind: 'call',
        feature: 'crafting',
        name: 'craft',
        sent: { itemID: 'drop-0', craft: 'crafting/sharpen' },
      },
    ],
  },
];

import type { FeatureExample } from '@vers/feature';

export const examples: ReadonlyArray<FeatureExample> = [
  {
    name: 'Sharpen the first drop',
    steps: [
      // a few fights, for the claws that it costs
      { kind: 'fight', activityID: 'map-fight', nodeID: '0_0' },
      { kind: 'fight', activityID: 'map-fight', nodeID: '0_0' },
      { kind: 'fight', activityID: 'map-fight', nodeID: '0_0' },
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

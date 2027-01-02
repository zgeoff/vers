import type { FeatureExample } from '@vers/feature';

export const examples: ReadonlyArray<FeatureExample> = [
  {
    name: 'Sell the first drop for gold',
    steps: [
      { kind: 'fight', activityID: 'map-fight', nodeID: '0_0' },
      { kind: 'call', feature: 'shop', name: 'listOffers', sent: { afterID: null } },
      { kind: 'call', feature: 'shop', name: 'sell', sent: { itemID: 'drop-0' } },
    ],
  },
];

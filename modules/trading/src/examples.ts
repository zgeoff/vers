import type { FeatureExample } from '@vers/feature';

export const examples: ReadonlyArray<FeatureExample> = [
  {
    name: 'Put the first drop up for sale',
    steps: [
      { kind: 'fight', activityID: 'map-fight', nodeID: '0_0' },
      { kind: 'call', feature: 'trading', name: 'putUp', sent: { itemID: 'drop-0', price: 50 } },
      { kind: 'call', feature: 'trading', name: 'readMine', sent: {} },
      { kind: 'call', feature: 'trading', name: 'browse', sent: { afterID: null } },
    ],
  },
];

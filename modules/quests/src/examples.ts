import type { FeatureExample } from '@vers/feature';

export const examples: ReadonlyArray<FeatureExample> = [
  {
    name: 'Five wolves and a head pay once each',
    steps: [
      { kind: 'call', feature: 'quests', name: 'take', sent: { questID: 'five-wolves' } },
      { kind: 'call', feature: 'quests', name: 'take', sent: { questID: 'wolf-hunt' } },
      { kind: 'fight', activityID: 'map-fight', nodeID: '0_0' },
      { kind: 'fight', activityID: 'map-fight', nodeID: '0_0' },
      { kind: 'fight', activityID: 'map-fight', nodeID: '0_0' },
      { kind: 'call', feature: 'quests', name: 'claim', sent: { questID: 'five-wolves' } },
      { kind: 'call', feature: 'quests', name: 'claim', sent: { questID: 'five-wolves' } },
      { kind: 'call', feature: 'quests', name: 'handIn', sent: { questID: 'wolf-hunt' } },
      { kind: 'call', feature: 'quests', name: 'handIn', sent: { questID: 'wolf-hunt' } },
    ],
  },
];

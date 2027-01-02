import type { SoloExample } from '@vers/feature';

export const examples: ReadonlyArray<SoloExample> = [
  {
    name: 'Create a guild, and find it',
    steps: [
      { kind: 'call', feature: 'guild', name: 'create', sent: { name: 'Iron Wolves' } },
      { kind: 'call', feature: 'guild', name: 'readGuild', sent: {} },
    ],
  },
];

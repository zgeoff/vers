import type { FileShape } from '@vers/sqlite';

export const featuresShape = {
  name: 'features.db',
  applicationID: 0x76670003,
  migrations: [],
  onRestore: null,
} as const satisfies FileShape;

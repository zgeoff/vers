import type { FileShape } from '@vers/sqlite';

export const saveShape = {
  name: 'save.db',
  applicationID: 0x76670004,
  migrations: [],
  onRestore: null,
} as const satisfies FileShape;

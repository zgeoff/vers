import type { FileShape } from '@vers/sqlite';

export const accountsShape = {
  name: 'accounts.db',
  applicationID: 0x76670002,
  migrations: [],
  onRestore: null,
} as const satisfies FileShape;

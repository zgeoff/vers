import type { FileShape } from '@vers/sqlite';

export const gameShape = {
  name: 'game.db',
  applicationID: 0x76670001,
  migrations: [],
  onRestore: null,
} as const satisfies FileShape;

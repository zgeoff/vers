import type { FileShape } from './types';

export const fileShapes = {
  game: { name: 'game.db', applicationID: 0x76670001, migrations: [], onRestore: null },
  accounts: { name: 'accounts.db', applicationID: 0x76670002, migrations: [], onRestore: null },
  features: { name: 'features.db', applicationID: 0x76670003, migrations: [], onRestore: null },
} as const satisfies Record<string, FileShape>;

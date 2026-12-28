import type { FileShape } from '@vers/sqlite';
import { createSaveIdentity } from './create-save-identity';

export const saveShape = {
  name: 'save.db',
  applicationID: 0x76670004,
  migrations: [createSaveIdentity],
  onRestore: null,
} as const satisfies FileShape;

import type { Engine } from '@vers/sqlite';

// the save's files, each opened by the name of its shape
export interface Files {
  readonly open: (name: string) => Engine;
}

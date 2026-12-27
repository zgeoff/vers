import type { Engine } from '@vers/sqlite';

export interface BrowserFiles {
  readonly open: (name: string) => Engine;
  readonly readBytes: (name: string) => Uint8Array;
  readonly writeBytes: (name: string, bytes: Uint8Array) => void;
  readonly close: () => void;
}

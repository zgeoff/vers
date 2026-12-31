import type { Engine, FileShape } from '@vers/sqlite';
import type { Clock } from '@zgeoff/std';

export interface ServerFile {
  readonly shape: FileShape;
  readonly openEngine: (path: string) => Engine;
  readonly path: string;

  // how long the service stays down after a restore
  readonly waitMs: number;
  readonly litestream: Litestream;
  readonly clock: Pick<Clock, 'now'>;
}

export interface Litestream {
  readonly binary: string;
  readonly config: string;
  readonly env: Readonly<Record<string, string | undefined>>;
}

export type Restored =
  | { readonly kind: 'failed'; readonly why: string }
  | { readonly kind: 'no-copy' }
  | {
      readonly kind: 'restored';
      readonly copiedAtMs: number;
      readonly lostMs: number;
      readonly startsAtMs: number;
    };

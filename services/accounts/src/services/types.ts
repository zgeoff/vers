import type { SQLiteFile } from '@vers/sqlite';
import type { Clock } from '@zgeoff/std';
import type { CryptoKey } from 'jose';

export interface PlayerKeys {
  readonly token: { readonly id: string; readonly privateKey: CryptoKey };
  readonly yes: CryptoKey;
}

export interface ServiceCallDeps {
  readonly clock: Clock;
  readonly file: SQLiteFile;
  readonly keys: PlayerKeys;
}

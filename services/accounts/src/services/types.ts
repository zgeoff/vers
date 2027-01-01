import type { Caller, PublicKeys } from '@vers/caller';
import type { SQLiteFile } from '@vers/sqlite';
import type { Clock } from '@zgeoff/std';
import type { CryptoKey } from 'jose';

export interface PlayerKeys {
  readonly token: { readonly id: string; readonly privateKey: CryptoKey };
  readonly yes: CryptoKey;
}

export interface ServiceCallSettings {
  readonly keys: PlayerKeys;
  readonly publicKeys: PublicKeys;
}

export interface ServiceCallDeps {
  readonly clock: Clock;
  readonly file: SQLiteFile;
  readonly keys: PlayerKeys;
}

export interface ServiceRoutes {
  readonly handleServiceCall: (
    request: Request,
    caller: Extract<Caller, { kind: 'service' }>,
    reportError: (error: unknown) => void,
  ) => Promise<Response>;
}

import type { Json } from '@vers/canonical-json';

export interface Entry {
  readonly id: string;
  readonly avatarID: string;
  readonly historyID: string;
  readonly previousID: string;
  readonly version: number;
  readonly kind: string;
  readonly role: 'closes' | 'opens' | 'other';
  readonly body: Json;
  readonly facts: ReadonlyArray<{ readonly id: string; readonly hash: string }>;
  readonly playedMs: number;
  readonly result: string;
  readonly stated: Stated;
  readonly deviceAtMs: number;
}

export interface Step {
  readonly id: string;
  readonly openEntryID: string;
  readonly previousID: string;
  readonly atMs: number;
  readonly result: string;
}

export interface Stated {
  readonly core: Json;
  readonly puts: ReadonlyArray<{ readonly key: Json; readonly value: Json | null }>;
  readonly pay: Json;
}

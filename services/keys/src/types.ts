import type { KeyAnswer, Link } from '@vers/caller';
import type { LootKeys } from '@vers/play/contract';

type Key = Extract<KeyAnswer, { kind: 'key' }>;

export type KeyReaders = {
  readonly [Call in keyof LootKeys]: (...args: Parameters<LootKeys[Call]>) => Promise<Key>;
};

export interface KeysParts {
  readonly link: Link<KeyReaders>;
  readonly root: Uint8Array;
}

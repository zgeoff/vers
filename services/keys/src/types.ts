import type { Link } from '@vers/caller';
import type { LootKeys } from '@vers/play/contract';

export interface KeysParts {
  readonly link: Link<LootKeys>;
  readonly root: Uint8Array;
}

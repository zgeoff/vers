import type { Answer, Claimed, Draft, Meta, PlayRows, PlayScope, StoreAnswer } from '../types';

export interface Mark {
  readonly nowMs: number;
  readonly returning: boolean;
  readonly cold: boolean;
}

export interface StoreWriter {
  readonly isBound: boolean;
  readonly playFormat: number;
  readonly claim: () => Promise<Claimed>;
  readonly waitForClaim: () => Promise<void>;
  readonly isCurrent: () => boolean;
  readonly isNamed: (meta: Meta) => boolean;
  readonly owns: (accountID: string) => boolean;
}

export type Commit = <Input>(
  input: Input,
  pickScope: (copy: Input) => PlayScope,
  decide: (draft: Draft, rows: PlayRows, copy: Input) => Answer,
) => Promise<StoreAnswer>;

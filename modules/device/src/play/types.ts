import type { RulesVersion } from '@vers/play/contract';
import type { Rules } from '@vers/rules';
import type { ChoiceTap } from '../gear/types';
import type { LeaveTap, StartTap } from '../types';

export type PlayTap = StartTap | LeaveTap | ChoiceTap;

// a tap with the save that the player saw when they made it
export type BoundTap = PlayTap & {
  readonly generation: number | undefined;
  readonly entryID: string | undefined;
  readonly historyID: string | undefined;
  readonly signInNumber: number | undefined;
};

// what the player did, named by the entry that opened the fight
export type FightNews =
  | { readonly kind: 'fight-started'; readonly openID: string; readonly nodeID: string }
  | { readonly kind: 'fight-won'; readonly openID: string };

export interface RulesFiles {
  readonly prepare: (
    version: RulesVersion,
  ) => Promise<{ readonly kind: 'not-available' | 'ready' }>;
  readonly load: (versionNumber: number) => Promise<LoadedRules>;
}

export type LoadedRules =
  | { readonly kind: 'loaded'; readonly rules: Rules }
  | { readonly kind: 'not-here' };

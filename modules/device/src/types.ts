import type { Json } from '@vers/canonical-json';
import type { News, OpenedAvatar, Plan, RulesVersion } from '@vers/play/contract';
import type { Rules } from '@vers/rules';

export interface SavedAvatar {
  readonly identity: SavedIdentity;
  readonly play: SavedPlay;
  readonly sent: SavedSent;
}

export interface SavedPlay {
  readonly lastLinkID: string | null;
  readonly tipEntryID: string | null;
  readonly openStage: { readonly entryID: string; readonly version: RulesVersion } | null;
  readonly core: Json | null;
  readonly plan: Plan | null;
  readonly playedUntilMs: number;
}

export interface SavedIdentity {
  readonly avatarID: string;
  readonly accountID: string;
  readonly name: string;
  readonly way: OpenedAvatar['way'];
  readonly mapSeed: number;
  readonly historyID: string;
  readonly historyAfterID: string | null;
}

export interface SavedSent {
  readonly lastStoredID: string | null;
  readonly planNumber: number;
  readonly news: News | null;
  readonly newsAtMs: number;
  readonly endedBy: string | null;
}

export interface RulesFiles {
  readonly prepare: (
    version: RulesVersion,
  ) => Promise<{ readonly kind: 'not-available' | 'ready' }>;
  readonly load: (versionNumber: number) => Promise<LoadedRules>;
}

export type LoadedRules =
  | { readonly kind: 'loaded'; readonly rules: Rules }
  | { readonly kind: 'not-here' };

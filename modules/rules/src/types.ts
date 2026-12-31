import type { Json } from '@vers/canonical-json';
import type { Entry, Stated } from '@vers/chain';
import type { Stage, StageInput, StageOptions, StageOutcome } from '@vers/fight';
import type { Item } from '@vers/item';
import type { Count, Mark } from '@vers/ledger-contract';
import type {
  AvatarCore,
  ContentDocument,
  FactKey,
  OpenStageBody,
  RecordKey,
  RefusalReason,
  RevealedNode,
  RuleAnswer,
  RuleContext,
  Sources,
  StagePay,
  StagePlace,
} from './avatar/index';

export type * from './avatar/index';

export type Drop = {
  readonly needs: Mark | null;
} & (
  | { readonly kind: 'item'; readonly item: Item }
  | { readonly kind: 'count'; readonly count: Count }
);

export interface FightSampleInput {
  readonly content: ContentDocument;
  readonly activity: string;
  readonly pool: string;
  readonly difficulty: 1 | 100;
  readonly fightSeed: string;
}

export type FightSample =
  | { readonly kind: 'refused'; readonly reason: RefusalReason }
  | {
      readonly kind: 'played';
      readonly outcome: StageOutcome;
      readonly lifeMilli: number;
      readonly maxLifeMilli: number;
      readonly chargedMs: number;
      readonly xpChange: number;
      readonly damage: ReadonlyArray<Readonly<{ by: string; from: string; lostMilli: number }>>;
      readonly drops: ReadonlyArray<
        Readonly<{ rolls: number; chanceMillionths: number; least: number; most: number }>
      >;
    };

export interface Rules {
  readonly buildFightSample: (input: FightSampleInput) => FightSample;
  readonly createCore: () => AvatarCore;
  readonly readCore: (stored: Json) => AvatarCore;
  readonly readRecord: (key: RecordKey, stored: Json) => Json;
  readonly pickLevel: (core: AvatarCore) => number;
  readonly pickEntryRole: (kind: string) => Entry['role'];
  readonly collectFacts: (core: AvatarCore, draft: EntryDraft) => ReadonlyArray<FactKey>;
  readonly collectReads: (
    sources: Sources,
    core: AvatarCore,
    draft: EntryDraft,
  ) => ReadonlyArray<RecordKey>;
  readonly completeDraft: (input: ApplyInput, core: AvatarCore, draft: EntryDraft) => EntryDraft;
  readonly applyEntry: (input: ApplyInput, core: AvatarCore, draft: EntryDraft) => RuleAnswer;
  readonly createStage: (input: StageInput, options?: StageOptions) => Stage;
  readonly rollDrops: (input: RollDropsInput) => ReadonlyArray<Drop>;
  readonly buildStageInput: (
    sources: Sources,
    place: StagePlace,
    body: OpenStageBody,
  ) => StageInput;
}

export interface ApplyInput extends Omit<RuleContext, 'playStage'> {
  readonly stage: Stage | null;
}

export interface RollDropsInput extends Pick<StagePay, 'drops' | 'marks'> {
  readonly content: ContentDocument;
  readonly entryID: string;
  readonly place: StagePlace;
  readonly stageKey: Uint8Array;
}

export type EntryDraft = Pick<Entry, 'body' | 'kind'>;

export interface SharedChain {
  readonly name: string;
  readonly version: number;
  readonly content: ContentDocument;
  readonly facts: ReadonlyArray<RevealedNode>;
  readonly mapSeed: number;
  readonly avatarID: string;
  readonly from: Stated;
  readonly drafts: ReadonlyArray<EntryDraft>;
}

export type ChainResult = ReadonlyArray<
  { readonly result: string } | { readonly refused: RefusalReason }
>;

export interface FileResults {
  readonly shape: number;
  readonly lowestAppNumber: number;
  readonly chains: ReadonlyArray<{ readonly input: SharedChain; readonly result: ChainResult }>;
  readonly lastStates: Readonly<Record<string, Stated>>;
}

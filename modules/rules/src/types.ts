import type { Json } from '@vers/canonical-json';
import type { Entry, Stated } from '@vers/chain';
import type { EncounterDefinition, Stage, StageInput, StageOptions } from '@vers/fight';
import type { Item } from '@vers/item';
import type { Count, Mark } from '@vers/ledger-contract';
import type {
  AvatarCore,
  ContentDocument,
  EncounterInput,
  Fact,
  FactKey,
  OpenStageBody,
  RecordKey,
  RefusalReason,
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

export interface Rules {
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

// what the file exports. The game calls buildEncounter only inside it, and a tool calls it outside
export interface RulesFile extends Rules {
  readonly buildEncounter: (input: EncounterInput) => EncounterDefinition;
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
  readonly facts: ReadonlyArray<Fact>;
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

import type { Json } from '@vers/canonical-json';
import type { Entry } from '@vers/chain';
import type { Build, StageCondition, StageInput, StageOutcome, StageTally } from '@vers/fight';
import type { ItemContent } from '@vers/item';
import type { CountedContent, Mark, Name } from '@vers/ledger-contract';
import type { Figure } from '@vers/report';

export interface AvatarCore {
  readonly shape: number;
  readonly xp: number;
  readonly playedMs: number;
  readonly openStage: OpenStage | null;
}

export interface OpenStage {
  readonly id: string;
  readonly version: number;
  readonly activityID: string;
  readonly place: StagePlace;
  readonly input: StageInput;
  readonly marks: ReadonlyArray<Mark>;
}

export interface StagePlace {
  readonly avatarID: string;
  readonly nodeID: string;
  readonly startNumber: number;
  readonly stageNumber: number;
}

export interface RecordKey {
  readonly kind: 'node';
  readonly id: string;
}

export interface NodeRecord {
  readonly shape: number;
  readonly starts: number;
  readonly isCleared: boolean;
}

export interface EntryRule<Tap, Body extends Tap> {
  readonly role: Entry['role'];
  readonly parseTap: (value: Json) => Tap | undefined;
  readonly parseBody: (value: Json) => Body | undefined;
  readonly collectFacts: (core: AvatarCore, tap: Tap) => ReadonlyArray<FactKey>;
  readonly collectReads: (sources: Sources, core: AvatarCore, tap: Tap) => ReadonlyArray<RecordKey>;
  readonly completeBody: (context: RuleContext, core: AvatarCore, tap: Tap) => Body;
  readonly apply: (context: RuleContext, core: AvatarCore, body: Body) => RuleAnswer;
}

export interface Entries {
  readonly 'open-stage': EntryRule<OpenStageTap, OpenStageBody>;
  readonly 'close-stage': EntryRule<CloseStageBody, CloseStageBody>;
}

export interface FactKey {
  readonly kind: 'revealed-node';
  readonly id: string;
}

export interface RevealedNode extends FactKey {
  readonly seed: string;
  readonly contentsRoll: number;
}

export interface FactReader {
  readonly read: (key: FactKey) => RevealedNode | undefined;
}

export interface RecordReader {
  readonly read: (key: RecordKey) => Json | undefined;
}

export interface Sources {
  readonly content: ContentDocument;
  readonly facts: FactReader;
  readonly mapSeed: number;
}

export interface RuleContext extends Sources {
  readonly avatarID: string;
  readonly version: number;
  readonly records: RecordReader;
  readonly playStage: (input: StageInput, untilMs: number) => StageOutcome;
}

export type RuleAnswer =
  | {
      readonly kind: 'applied';
      readonly core: AvatarCore;
      readonly puts: ReadonlyArray<{ readonly key: RecordKey; readonly value: Json | null }>;
      readonly playedMs: number;
      readonly pay: StagePay | null;
    }
  | { readonly kind: 'refused'; readonly reason: RefusalReason };

export interface StagePay {
  readonly drops: StageTally['drops'];
  readonly marks: ReadonlyArray<Mark>;
  readonly figures: ReadonlyArray<Figure>;
}

export type RefusalReason =
  | 'malformed'
  | 'unknown-activity'
  | 'not-revealed'
  | 'not-reachable'
  | 'build-differs'
  | 'stage-not-open'
  | 'stage-version-differs'
  | 'stage-not-over';

export interface OpenStageTap {
  readonly run: { readonly kind: 'start'; readonly activityID: string; readonly nodeID: string };
  readonly marks: ReadonlyArray<Mark>;
}

export interface OpenStageBody extends OpenStageTap {
  readonly build: Build;
  readonly condition: StageCondition;
}

export interface CloseStageBody {
  readonly stageID: string;
  readonly lastStepID: string | null;
  readonly end: 'ended' | 'left';
  readonly atMs: number;
}

export interface ActivityPolicy {
  readonly id: string;
  readonly startCostMs: number;
  readonly maximumMs: number;
  readonly encounter: ArrivalsPolicy | WavesPolicy;
}

export interface WavesPolicy {
  readonly kind: 'waves';
}

export interface ArrivalsPolicy {
  readonly kind: 'arrivals';
  readonly everyMs: number;
  readonly lastsMs: number;
}

export interface EncounterInput {
  readonly content: ContentDocument;
  readonly activity: ActivityPolicy;
  readonly pool: EncounterPool;
  readonly difficulty: number;
  readonly seed: string;
}

export interface EnemyDrops {
  readonly enemy: string;
  readonly gives: ReadonlyArray<EnemyDrop>;
}

export type EnemyDrop = {
  readonly name: Name;
  readonly chance: number;
  readonly needs: Name | null;
} & (
  | { readonly kind: 'item' }
  | { readonly kind: 'count'; readonly least: number; readonly most: number }
);

export interface ContentDocument {
  readonly contentVersion: string;
  readonly encounter: {
    readonly contentVersion: string;
    readonly archetypes: ReadonlyArray<{
      readonly id: string;
      readonly name: string;
      readonly baseLevel: number;
      readonly baseLife: number;
      readonly baseXP: number;
      readonly lines: Build['lines'];
      readonly skills: Build['skills'];
    }>;
    readonly pools: readonly [EncounterPool, ...Array<EncounterPool>];
    readonly tuning: {
      readonly waveCountMin: number;
      readonly waveCountMax: number;
      readonly waveSizeMin: number;
      readonly waveSizeMax: number;
      readonly difficultyScalingFactor: number;
    };
  };
  readonly activities: ReadonlyArray<ActivityPolicy>;
  readonly items: ItemContent;
  readonly counted: ReadonlyArray<CountedContent>;
  readonly drops: ReadonlyArray<EnemyDrops>;
}

export interface EncounterPool {
  readonly id: string;
  readonly entries: readonly [PoolEntry, ...Array<PoolEntry>];
}

export interface PoolEntry {
  readonly archetypeID: string;
  readonly weight: number;
}

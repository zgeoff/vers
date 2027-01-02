import type { Json } from '@vers/canonical-json';
import type { Entry } from '@vers/chain';
import type {
  Build,
  EncounterPolicy,
  StageCondition,
  StageInput,
  StageOutcome,
  StageTally,
} from '@vers/fight';
import type { ItemContent } from '@vers/item';
import type { CountedContent, ItemClass, ItemID, Mark, Name } from '@vers/ledger-contract';
import type { Figure, Worn } from '@vers/report';
import type { StatLine, StatName } from '@vers/stats';

export interface AvatarCore {
  readonly shape: number;
  readonly xp: number;
  readonly playedMs: number;
  readonly openStage: OpenStage | null;

  // null when no run is at a break
  readonly runBreak: RunBreak | null;
}

export interface RunBreak {
  readonly activityID: string;
  readonly nodeID: string;

  // the first stage of a run is 0
  readonly nextStage: number;
}

export interface OpenStage {
  readonly id: string;
  readonly version: number;
  readonly activityID: string;
  readonly place: StagePlace;
  readonly input: StageInput;
  readonly marks: ReadonlyArray<Mark>;

  // what the avatar wore at the start, in slot order, for the report of this stage
  readonly worn: ReadonlyArray<Worn>;
}

export interface StagePlace {
  readonly avatarID: string;
  readonly nodeID: string;
  readonly startNumber: number;
  readonly stageNumber: number;
}

export type RecordKey = BuildKey | NodeKey;

export interface NodeKey {
  readonly kind: 'node';
  readonly id: string;
}

export interface BuildKey {
  readonly kind: 'build';
  readonly id: 'build';
}

// the ID of one of the content's slots
export type Slot = string;

// what fills each slot. An empty slot has no key
export type WornItems = Readonly<Record<Slot, ItemID>>;

export interface BuildRecord {
  readonly shape: number;
  readonly worn: WornItems;

  // null until the first choice
  readonly skillID: string | null;
}

// what a build adds to the avatar's level. An empty slot has no lines here
export interface BuildChoices {
  readonly lines: ReadonlyMap<Slot, ReadonlyArray<StatLine>>;
  readonly skillID: string | null;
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
  readonly 'end-run': EntryRule<EndRunBody, EndRunBody>;
  readonly wear: EntryRule<WearBody, WearBody>;
  readonly 'choose-skill': EntryRule<ChooseSkillBody, ChooseSkillBody>;
}

export type FactKey = RevealedNodeKey | WearKey;

export type Fact = RevealedNode | WearFact;

export interface RevealedNodeKey {
  readonly kind: 'revealed-node';
  readonly id: string;
}

export interface RevealedNode extends RevealedNodeKey {
  readonly seed: string;
  readonly contentsRoll: number;
}

export interface WearKey {
  readonly kind: 'wear';
  readonly id: ItemID;
}

export interface WearFact extends WearKey {
  readonly class: ItemClass;

  // the item's own lines, so a content change never alters a fight that waits for its proof
  readonly lines: ReadonlyArray<Readonly<{ stat: StatName; amount: number }>>;
  readonly rightID: string;
}

// a fact from outside, where a stat can be any version's
export type SentFact = RevealedNode | SentWearFact;

export interface SentWearFact extends Omit<WearFact, 'lines'> {
  readonly lines: ReadonlyArray<Readonly<{ stat: string; amount: number }>>;
}

export interface FactReader {
  readonly read: (key: FactKey) => Fact | undefined;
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
  | 'run-at-break'
  | 'build-differs'
  | 'stage-not-open'
  | 'stage-version-differs'
  | 'stage-not-over';

export interface WearBody {
  readonly slot: Slot;
  readonly itemID: ItemID | null;
}

export interface ChooseSkillBody {
  readonly skillID: string;
}

export interface StartRun {
  readonly kind: 'start';
  readonly activityID: string;
  readonly nodeID: string;
}

// opens the stage that the break waits for
export interface NextStage {
  readonly kind: 'next';
}

// the player gives the run up at a break
export type EndRunBody = Readonly<Record<string, never>>;

export interface OpenStageTap {
  readonly run: NextStage | StartRun;
  readonly marks: ReadonlyArray<Mark>;

  // all that the build record names, a slot that the content took away included
  readonly worn: WornItems;
}

export interface StartingAvatar {
  readonly build: Build;
  readonly condition: StageCondition;
}

export interface OpenStageBody extends OpenStageTap, StartingAvatar {}

// what fights a stage, and in which activity
export interface StageStart extends StartingAvatar {
  readonly activityID: string;
}

export interface CloseStageBody {
  readonly stageID: string;
  readonly lastStepID: string | null;
  readonly end: 'ended' | 'left';
  readonly atMs: number;
}

export interface ActivityPolicy {
  readonly id: string;

  // what the player picks it by
  readonly title: string;

  // the wait before each stage, and the longest that each can last
  readonly startCostMs: number;
  readonly maximumMs: number;

  // the fights of one run, in order
  readonly stages: readonly [EncounterPolicy, ...Array<EncounterPolicy>];
}

export interface EncounterInput {
  readonly content: ContentDocument;
  readonly policy: EncounterPolicy;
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
      // what each point of difficulty above the first adds to an enemy's life, damage and XP
      readonly growthPercent: number;
    };
  };

  // what every avatar has, whatever it wears
  readonly avatar: { readonly lines: ReadonlyArray<AvatarLine> };
  readonly activities: ReadonlyArray<ActivityPolicy>;
  readonly stats: ReadonlyArray<StatContent>;
  readonly effects: ReadonlyArray<EffectContent>;
  readonly items: ItemContent;
  readonly gear: GearContent;
  readonly counted: ReadonlyArray<CountedContent>;
  readonly drops: ReadonlyArray<EnemyDrops>;
}

// how a screen words a line of this stat
export interface StatContent {
  readonly name: StatName;
  readonly title: string;

  // thousandths of a point, or millionths of a chance
  readonly unit: 'chance' | 'points';
}

// how a screen shows an effect on a fighter that has it
export interface EffectContent {
  readonly id: string;
  readonly title: string;

  // whether it helps its fighter or harms it
  readonly kind: 'buff' | 'debuff';
}

export interface AvatarLine extends StatLine {
  // added for each level after the first
  readonly perLevel: number;
}

export interface GearContent {
  // in the order in which gear adds its lines to a build, and in which a report lists it
  readonly slots: ReadonlyArray<SlotContent>;

  // the first is the skill of an avatar that never chose
  readonly skills: readonly [SkillContent, ...Array<SkillContent>];
}

export interface SlotContent {
  readonly id: Slot;
  readonly title: string;

  // the classes of item that it takes. Two slots can take one class
  readonly takes: ReadonlyArray<ItemClass>;

  // what the avatar gets from the slot while it is empty, such as the weapon that it starts with
  readonly emptyLines: ReadonlyArray<StatLine>;
}

export interface SkillContent {
  readonly id: string;
  readonly title: string;
  readonly leastMilli: number;
  readonly mostMilli: number;
  readonly attackMs: number;
}

export interface EncounterPool {
  readonly id: string;
  readonly entries: readonly [PoolEntry, ...Array<PoolEntry>];
}

export interface PoolEntry {
  readonly archetypeID: string;
  readonly weight: number;
}

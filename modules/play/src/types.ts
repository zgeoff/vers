import type { Clock, KeyAnswer, Link, RunningService, Unknown } from '@vers/caller';
import type { Json } from '@vers/canonical-json';
import type { Entry, Stated, Step } from '@vers/chain';
import type { Item, ItemContent } from '@vers/item';
import type {
  Account,
  AvatarLedger,
  Completion,
  FeatureLedger,
  FeatureLimits,
  GearRow,
  LedgerPorts,
} from '@vers/ledger';
import type { AccountID, AvatarID, Count, ItemID, Mark } from '@vers/ledger-contract';
import type { Figure, PlayReport, Worn } from '@vers/report';
import type {
  ContentDocument,
  Drop,
  FileResults,
  OpenStageTap,
  RecordKey,
  RevealedNode,
  SentFact,
  SentWearFact,
  SharedChain,
} from '@vers/rules';
import type { SQLiteFile } from '@vers/sqlite';
import type { NamedAvatar, NamedGoods, ReadNamesInput } from './names/types';
import type { TestAccounts } from './test-accounts/types';

export type { AvatarLedger, FeatureLedger, GearRow } from '@vers/ledger';

export type ChainLink =
  | { readonly kind: 'entry'; readonly entry: Entry }
  | { readonly kind: 'step'; readonly step: Step };

export interface DeliverInput {
  readonly avatarID: string;
  readonly deviceID: string;
  readonly historyID: string;
  readonly afterID: string | null;
  readonly links: ReadonlyArray<ChainLink>;
  readonly plan: Plan | null;

  // the right behind each item that the entries name, so a restored game can prepare it again
  readonly rights: ReadonlyArray<GearRight>;
}

export interface GearRight {
  readonly itemID: ItemID;
  readonly rightID: string;
}

export interface DeliverReply {
  readonly lastStoredID: string | null;
  readonly planNumber: number;
  readonly news: News;
  readonly outcome:
    | { readonly kind: 'landed' }
    | { readonly kind: 'wait'; readonly reason: WaitReason; readonly retryAfterMs: number }
    | { readonly kind: 'never'; readonly fromID: string; readonly reason: NeverReason }
    | { readonly kind: 'resend' }
    | { readonly kind: 'history-unknown' }
    | { readonly kind: 'history-ended'; readonly historyID: string; readonly reason: HistoryEnd };
}

export type WaitReason =
  | 'not-enough-time'
  | 'server-catching-up'
  | 'too-much-unpaid'
  | 'version-not-known-yet';

export type NeverReason =
  | 'fact-lost'
  | 'malformed'
  | 'stage-too-long'
  | 'version-expired'
  | 'version-went-back';

export type HistoryEnd = 'avatar-deleted' | 'signed-out' | 'taken-over';

export interface News {
  readonly settledID: string | null;
  readonly versions: ReadonlyArray<RulesVersion>;
  readonly timeLeftMs: number | null;
  readonly marks: ReadonlyArray<Mark>;
  readonly isHeld: boolean;
  readonly askAgainMs: number | null;
}

export interface Plan {
  readonly number: number;
  readonly repeats: OpenStageTap['run'] | null;
  readonly afterDefeat: 'retry' | 'stop';
}

export interface OpenedAvatar {
  readonly kind: 'opened';
  readonly name: string;
  readonly way: 'self-found' | 'trade';
  readonly mapSeed: number;
  readonly historyID: string;
  readonly historyAfterID: string | null;
  readonly lastStoredID: string | null;
  readonly tipEntryID: string | null;
  readonly core: Json | null;
  readonly openStage: {
    readonly entryID: string;
    readonly version: RulesVersion;
    readonly steps: ReadonlyArray<Step>;
  } | null;
  readonly storedIDs: ReadonlyArray<string>;

  // one fact for each live right
  readonly gear: ReadonlyArray<SentWearFact>;
  readonly plan: Plan | null;
  readonly sinceLastLinkMs: number | null;
  readonly news: News;
}

export interface Reward {
  readonly entryID: string;
  readonly xp: number;
  readonly items: ReadonlyArray<Item>;
  readonly counts: ReadonlyArray<Count>;
}

export interface OwnGoods {
  readonly account: Account;
  readonly gear: ReadonlyArray<GearRow>;
}

export interface Player {
  readonly accountID: AccountID;
  readonly sessionID: string | null;
}

export interface CreateAvatarInput {
  readonly requestID: string;
  readonly name: string;
  readonly way: 'self-found' | 'trade';
}

export interface ListedAvatar {
  readonly avatarID: AvatarID;
  readonly name: string;
  readonly way: 'self-found' | 'trade';
  readonly xp: number;
  readonly level: number;
  readonly createdAtMs: number;
}

export interface SettledState {
  readonly entryID: string | null;

  // the entry that opened the stage still open here, which a choice can follow
  readonly openEntryID: string | null;
  readonly avatarID: AvatarID;
  readonly mapSeed: number;
  readonly core: Json | null;
  readonly records: Stated['puts'];
  readonly xp: number;
  readonly level: number;
}

export interface PlayedEntry extends Entry {
  readonly steps: ReadonlyArray<Step>;
  readonly nodes: ReadonlyArray<RevealedNode>;
  readonly gear: ReadonlyArray<SentWearFact>;
  readonly content: ContentDocument;
}

export interface Difference {
  readonly path: string;
  readonly proved: Json;
  readonly sent: Json;
}

export interface Holds {
  readonly list: () => Promise<{ readonly holds: ReadonlyArray<HeldAvatar> }>;
  readonly retry: (input: RetryInput) => Promise<RetryAnswer>;
}

export type RetryAnswer =
  | { readonly kind: 'retried'; readonly retried: ReadonlyArray<AvatarID> }
  | {
      readonly kind: 'not-held';
      readonly held: ReadonlyArray<Pick<HeldAvatar, 'avatarID' | 'version'>>;
    };

export type RetryInput = { readonly avatar: AvatarID } | { readonly version: number };

export interface HeldAvatar {
  readonly avatarID: AvatarID;
  readonly entryID: string;
  readonly entryKind: Entry['kind'];
  readonly version: number;
  readonly othersOnVersion: number;
  readonly differences: ReadonlyArray<Difference>;
  readonly heldSinceMs: number;
  readonly waitingEntries: number;
}

export interface Replay {
  readonly play: (fight: FightToReplay) => Promise<Proof>;
  readonly playChains: (
    rulesFile: RulesSource,
    chains: ReadonlyArray<RecordedChain>,
  ) => Promise<ChainsAnswer>;
}

// the file's own rules read a chain, so its content and its refusals can be any version's
export interface RecordedChain {
  readonly input: Omit<SharedChain, 'content' | 'facts'> & {
    readonly content: object;
    readonly facts: ReadonlyArray<SentFact>;
  };
  readonly result: ReadonlyArray<{ readonly result: string } | { readonly refused: string }>;
}

export type ChainsAnswer =
  | Unknown
  | { readonly kind: 'busy' | 'match' | 'stopped' }
  | { readonly kind: 'differs'; readonly chain: string };

export interface RulesSource {
  readonly hash: string;
  readonly source: string;
}

export interface FightToReplay {
  readonly settled: SettledState;
  readonly entry: PlayedEntry;
  readonly rulesFile: RulesSource;
  readonly stageKey: Uint8Array | null;
}

export type Proof =
  | Unknown
  | { readonly kind: 'busy' }
  | { readonly kind: 'differs'; readonly differences: ReadonlyArray<Difference> }
  | {
      readonly kind: 'proved';
      readonly state: SettledState;
      readonly figures: ReadonlyArray<Figure>;
      readonly drops: ReadonlyArray<Drop>;

      // what the avatar wore when it opened the stage that this entry closes
      readonly worn: ReadonlyArray<Worn>;
    }
  | { readonly kind: 'stopped'; readonly reason: 'crashed' | 'deadline' | 'file-broken' };

export interface LootKeys {
  readonly readStageKey: (avatarID: AvatarID, closingEntryID: string) => Promise<KeyAnswer>;
  readonly readCraftKey: (avatarID: AvatarID, burntItemID: ItemID) => Promise<KeyAnswer>;
  readonly readNodeKey: (avatarID: AvatarID, nodeID: string) => Promise<KeyAnswer>;
}

interface PlayerSession {
  readonly accountID: string;
  readonly sessionID: string;
}

export interface Sessions {
  readonly readSession: (
    session: PlayerSession,
  ) => Promise<
    Unknown | { readonly kind: 'ended' } | { readonly kind: 'live'; readonly isQA: boolean }
  >;
}

export interface CallsToGame {
  readonly readCompletion: (
    feature: string,
    avatarID: AvatarID,
    key: string,
  ) => Promise<Completion>;
  readonly openLedger: (feature: string) => FeatureLedger;
  readonly openAvatarLedger: (avatarID: AvatarID) => AvatarLedger;

  // the live rarities, bases, affixes and crafts. The hash of them is a craft's revision
  readonly readItemContent: () => Promise<ItemContent>;
  readonly readReports: (after: number, limit: number) => Promise<ReportPage | Unknown>;
  readonly readAccountID: (avatarID: AvatarID) => Promise<AccountAnswer>;
}

export interface ReportPage {
  readonly kind: 'reports';
  readonly reports: ReadonlyArray<PlayReport>;
  readonly last: number;
}

export type AccountAnswer =
  | Unknown
  | { readonly kind: 'found'; readonly accountID: AccountID }
  | { readonly kind: 'not-found' };

export interface GameParts {
  readonly link: Link<GameCalls>;
  readonly file: SQLiteFile;
  readonly replay: Replay & { readonly fightsAtOnce: number };
  readonly signer: Pick<LedgerPorts, 'isSigned'>;
  readonly keys: LootKeys;
  readonly limits: FeatureLimits;

  // the features that are gone, whose holds alone can still be read and released
  readonly retired: ReadonlyArray<string>;
  readonly dayLimitMs: number | null;
  readonly random: (byteCount: number) => Uint8Array;
  readonly clock: Clock & { readonly schedule?: (fire: () => void, delayMs: number) => () => void };

  // tells an agent of a fault that no caller sees
  readonly reportError: (error: unknown) => void;
}

// opened before accounts is asked about the session, so the call's own transaction can refuse a device
// that was replaced meanwhile, and an answer that is too old
export interface SessionCheck {
  readonly signInNumber: number;
  readonly askedAtMs: number;
  readonly isQA?: boolean;
}

export interface HostedPlayerCalls extends PlayerCalls {
  readonly openSessionCheck: (player: Player) => SessionCheck;
  readonly createSignInNumber: (
    player: Player,
    check?: SessionCheck,
  ) => ReturnType<PlayerCalls['createSignInNumber']>;
  readonly takeDevice: (
    player: Player,
    input: TakeDeviceInput,
    check?: SessionCheck,
  ) => ReturnType<PlayerCalls['takeDevice']>;
  readonly leaveDevice: (
    player: Player,
    input: LeaveDeviceInput,
    check?: SessionCheck,
  ) => ReturnType<PlayerCalls['leaveDevice']>;
  readonly deleteAvatar: (
    player: Player,
    input: Parameters<PlayerCalls['deleteAvatar']>[1],
    check?: SessionCheck,
  ) => ReturnType<PlayerCalls['deleteAvatar']>;
}

export interface GameCalls {
  readonly players: HostedPlayerCalls;
  readonly services: CallsToGame;
  readonly tools: ToolCalls;
}

export interface ToolCalls {
  readonly holds: Holds;
  readonly content: ContentStore;
  readonly readRulesFile: (hash: string) => Promise<RulesFileAnswer>;
  readonly readReleasedContent: () => Promise<ContentAnswer>;
  readonly addVersion: AddVersion;
  readonly testAccounts: TestAccounts;
}

export type RulesFileAnswer =
  | { readonly kind: 'found'; readonly source: string }
  | { readonly kind: 'not-found' };

export interface RunningGame extends RunningService, Pick<ToolCalls, 'addVersion' | 'content'> {
  // null when a version is live already
  readonly addFirstVersion: (
    image: Parameters<AddVersion>[0],
  ) => Promise<Awaited<ReturnType<AddVersion>> | null>;
}

export interface RulesVersion {
  readonly number: number;
  readonly fileHash: string;
  readonly contentVersion: string;
  readonly lowestAppNumber: number;
  readonly goodForMs: number;
}

export type AddVersion = (
  input: VersionInput,
) => Promise<
  | { readonly kind: 'added'; readonly number: number; readonly contentVersion: string }
  | { readonly kind: 'chain-differs'; readonly chain: string }
  | { readonly kind: 'not-checked' }
  | { readonly kind: 'stale'; readonly live: number }
  | { readonly kind: 'unchanged'; readonly number: number }
>;

export interface BuiltRulesFile {
  readonly hash: string;
  readonly source: string;
  readonly results: Omit<FileResults, 'chains'> & { readonly chains: ReadonlyArray<RecordedChain> };
}

export interface ContentStore {
  readonly readContent: (version: string | null) => Promise<ContentAnswer>;
  readonly readLive: () => Promise<LiveVersion>;
  readonly publishContent: (
    content: ContentDocument,
    checkedAgainst: number,
  ) => Promise<PublishAnswer>;
}

export type ContentAnswer =
  | { readonly kind: 'found'; readonly content: ContentDocument }
  | { readonly kind: 'not-found' };

export type PublishAnswer =
  | { readonly kind: 'published'; readonly version: string }
  | { readonly kind: 'replaced'; readonly live: LiveVersion }
  | { readonly kind: 'stale'; readonly live: string };

export interface LiveVersion {
  readonly number: number;
  readonly fileHash: string;
  readonly contentVersion: string;
}

export interface ReportsTransaction {
  readonly add: (settled: SettledReport) => void;
}

export interface PlayerCalls {
  readonly deliver: (player: Player, input: DeliverInput) => Promise<DeliverReply>;
  readonly openAvatar: (
    player: Player,
    input: OpenAvatarInput,
  ) => Promise<OpenedAvatar | { kind: 'not-your-device'; storedIDs: ReadonlyArray<string> }>;
  readonly readRecords: (
    player: Player,
    input: ReadRecordsInput,
  ) => Promise<
    | {
        kind: 'page';
        records: ReadonlyArray<{ key: RecordKey; value: Json }>;
        nextID: string | null;
      }
    | { kind: 'moved' }
  >;
  readonly revealNodes: (
    player: Player,
    input: RevealNodesInput,
  ) => Promise<ReadonlyArray<RevealedNode>>;
  readonly readContent: (player: Player, input: ReadContentInput) => Promise<ContentDocument>;
  readonly readRulesFile: (player: Player, input: ReadRulesInput) => Promise<{ source: string }>;
  readonly readRewards: (
    player: Player,
    input: ReadRewardsInput,
  ) => Promise<
    | { kind: 'page'; rewards: ReadonlyArray<Reward>; nextCursor: string | null }
    | { kind: 'restart' }
  >;
  readonly readGoods: (player: Player, input: ReadGoodsInput) => Promise<OwnGoods>;
  readonly readNames: (player: Player, input: ReadNamesInput) => Promise<NamedGoods>;
  readonly prepareGear: (player: Player, input: GearInput) => Promise<PreparedGear>;
  readonly returnGear: (player: Player, input: GearInput) => Promise<ReturnedGear>;
  readonly createAvatar: (
    player: Player,
    input: CreateAvatarInput,
  ) => Promise<
    | { kind: 'created'; avatar: ListedAvatar }
    | { kind: 'name-taken' }
    | { kind: 'too-many'; most: 5 }
  >;
  readonly listAvatars: (player: Player) => Promise<ReadonlyArray<ListedAvatar>>;
  readonly renameAvatar: (
    player: Player,
    input: NamedAvatar,
  ) => Promise<{ kind: 'renamed' | 'name-taken' }>;
  readonly deleteAvatar: (
    player: Player,
    input: NamedAvatar,
  ) => Promise<{ kind: 'deleted' | 'name-differs' }>;
  readonly createSignInNumber: (player: Player) => Promise<{ signInNumber: number }>;
  readonly takeDevice: (
    player: Player,
    input: TakeDeviceInput,
  ) => Promise<
    | { kind: 'taken'; timeLeftMs: number | null; restoredToMs: number | null }
    | { kind: 'later-sign-in-won' }
  >;
  readonly leaveDevice: (
    player: Player,
    input: LeaveDeviceInput,
  ) => Promise<
    | {
        kind: 'left' | 'not-your-device';
        kept: ReadonlyArray<{ avatarID: string; lastEntryID: string | null }>;
      }
    | { kind: 'later-sign-in-won' | 'links-missing' }
  >;
}

export interface GearInput extends GearRight {
  readonly avatarID: string;
  readonly deviceID: string;
  readonly historyID: string;
}

export type PreparedGear =
  | { readonly kind: 'ready'; readonly fact: SentWearFact }
  | { readonly kind: 'refused' };

export interface ReturnedGear {
  readonly kind: 'refused' | 'returned';
}

interface VersionInput {
  readonly checkedAgainst: number | null;
  readonly rulesFile: BuiltRulesFile | null;
  readonly content: ContentInput | null;
}

// only what a release changed since the one before goes into the live content
export interface ContentInput {
  readonly kind: 'published' | 'released';
  readonly document: ContentDocument;
}

interface SettledReport {
  readonly entry: PlayedEntry;
  readonly figures: ReadonlyArray<Figure>;
}

interface OpenAvatarInput {
  avatarID: string;
  deviceID: string;
  unsentIDs: ReadonlyArray<string>;
}

interface ReadRecordsInput {
  avatarID: string;
  lastStoredID: string | null;
  afterID: string | null;
}

interface RevealNodesInput {
  avatarID: string;
  nodeIDs: ReadonlyArray<string>;
}

interface ReadContentInput {
  contentVersion: string;
}

interface ReadRulesInput {
  fileHash: string;
}

interface ReadRewardsInput {
  avatarID: string;
  cursor: string | null;
}

interface ReadGoodsInput {
  avatarID: string;
  afterID: string | null;
}

interface TakeDeviceInput {
  deviceID: string;
  signInNumber: number;
  histories: ReadonlyArray<{ avatarID: string; historyID: string; afterID: string | null }>;
}

interface LeaveDeviceInput {
  deviceID: string;
  signInNumber: number;
  keep: ReadonlyArray<{ avatarID: string; historyID: string; lastStoredID: string | null }>;
}

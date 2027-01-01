import type { Json } from '@vers/canonical-json';
import type {
  ChainLink,
  DeliverReply,
  News,
  OpenedAvatar,
  Plan,
  PlayerCalls,
  RulesVersion,
} from '@vers/play/contract';
import type {
  ContentDocument,
  Fact,
  FactKey,
  FactReader,
  RecordKey,
  RecordReader,
  RefusalReason,
  RevealedNode,
  Rules,
  WearFact,
} from '@vers/rules';
import type { createDeviceWriter } from './create-device-writer';
import type { GearCalls, RightChange, RightUses, SavedRight } from './gear/types';
import type { FrameFeed } from './play/create-frame-feed';
import type { FightNews, RulesFiles } from './play/types';

type Stage = ReturnType<Rules['createStage']>;

interface Clock {
  readonly now: () => number;
  readonly schedule: (fire: () => void, delayMs: number) => () => void;
  readonly sleep: (delayMs: number, signal?: AbortSignal) => Promise<void>;
}

export type GameClient = {
  readonly [K in keyof PlayerCalls]: PlayerCalls[K] extends (
    player: infer _Player,
    ...args: infer Args
  ) => Promise<infer Result>
    ? (...args: Args) => Promise<GameAnswer<Result>>
    : never;
};

export type DeviceRefusal =
  | RefusalReason
  | 'another-avatar-is-playing'
  | 'another-fight-is-open'
  | 'needs-connection'
  | 'no-avatar-chosen'
  | 'no-time-left'
  | 'other-tab-plays'
  | 'signed-out'
  | 'update-needed'
  | 'waiting-for-server';

export interface DeviceStatus {
  readonly mustSignIn: boolean;
  readonly mustUpdate: boolean;
  readonly isOffline: boolean;

  // play goes on at least until then with no delivery. Null with no run or no limit
  readonly playsUntilMs: number | null;
  readonly doing:
    | { readonly kind: 'idle' | 'other-tab-plays' | 'playing' | 'signed-out' }
    | { readonly kind: 'fight-starts'; readonly atMs: number }
    | {
        readonly kind: 'catching-up';
        readonly fromMs: number;
        readonly atMs: number;
        readonly toMs: number;
      }
    | { readonly kind: 'stopped'; readonly reason: DeviceRefusal | 'cannot-save' | 'step-differs' };
}

export interface PlayPorts {
  readonly clock: Clock;
  readonly faults: FaultReporter;

  // each call goes out as this account or not at all, whoever has signed in since
  readonly openGame: (accountID: string) => GameClient;
  readonly rulesFiles: RulesFiles;
  readonly screens: ScreenFeed;
  readonly session: SessionSource;
  readonly store: PlayStore;
  readonly wakes: WakeSource;
  readonly writer: WriterLock;
}

export type GameAnswer<Value> =
  | { readonly kind: 'answered'; readonly value: Value }
  | { readonly kind: 'no-answer' }
  | { readonly kind: 'app-outdated' }
  | { readonly kind: 'not-found' }
  | { readonly kind: 'session-expired' };

type Task = () => Promise<void>;

interface WriterLock {
  // onWait runs once, when another holder has the lock, so this one has to wait
  readonly runAsWriter: (signal: AbortSignal, run: Task, onWait: () => void) => Promise<void>;

  // runs it only when nobody holds the lock, and tells whether it did
  readonly runIfFree: (run: Task) => Promise<boolean>;
}

interface SessionSource {
  readonly readSession: () => Promise<{
    accountID: string;
    deviceID: string;
    isCurrent: () => boolean;
  } | null>;
}

interface WakeSource {
  readonly subscribe: (onWake: () => void) => () => void;
}

export interface ScreenFeed {
  readonly publishChange: (avatarID: string) => void;
  readonly publishFrame: (avatarID: string, shown: ShownStage) => void;
  readonly publishFight: (avatarID: string, news: FightNews) => void;
  readonly publishStatus: (status: DeviceStatus) => void;
}

export interface ShownStage {
  readonly stageID: string;
  readonly frame: ReturnType<Stage['readSnapshot']>;
  readonly end: ReturnType<Stage['readOutcome']>['end'];
  readonly closeID: string | null;
  readonly hits: ReadonlyArray<{
    readonly by: string;
    readonly to: string;
    readonly lostMilli: number;
  }>;
}

interface FaultReporter {
  readonly recordFault: (fault: DeviceFault) => void;
}

export type DeviceFault =
  | { readonly kind: 'cannot-save'; readonly cause: unknown }
  | { readonly kind: 'step-differs'; readonly openEntryID: string; readonly version: number };

export interface StartTap {
  readonly avatarID: string;
  readonly run: NonNullable<Plan['repeats']>;
  readonly leavesStageID: string | null;
}

export interface LeaveTap {
  readonly avatarID: string;
  readonly stageID: string;
}

export type TapAnswer =
  | { readonly kind: 'written' }
  | { readonly kind: 'refused'; readonly reason: DeviceRefusal }
  | { readonly kind: 'stopped'; readonly reason: 'cannot-save' };

interface SignOutWarning {
  // whose fights they were. Another tab may have signed another account in since
  readonly accountID: string;

  // how many fights the player was told they would lose
  readonly unsentFights: number;
}

export interface Device extends GearCalls {
  readonly writeAbsence: PlayStore['writeAbsence'];
  readonly writeReturn: (from: PlayPoint, nowMs: number) => Promise<StoreAnswer>;
  readonly acknowledgeCloses: PlayStore['acknowledgeCloses'];
  readonly run: (signal: AbortSignal) => Promise<void>;
  readonly signIn: () => Promise<
    | { readonly kind: 'signed-in' | 'later-sign-in-won' }
    | { readonly kind: 'stopped'; readonly reason: DeviceRefusal | 'cannot-save' }
  >;
  readonly signOut: (
    warned: SignOutWarning,
  ) => Promise<
    | { readonly kind: 'signed-out' | 'signed-in-since' | 'no-answer' }
    | { readonly kind: 'more-unsent'; readonly unsent: LostPlay }
  >;
  readonly chooseAvatar: (
    avatarID: string,
  ) => Promise<
    { readonly kind: 'chosen' } | { readonly kind: 'refused'; readonly reason: DeviceRefusal }
  >;
  readonly startStage: (tap: StartTap) => Promise<TapAnswer>;
  readonly leaveStage: (tap: LeaveTap) => Promise<TapAnswer>;
  readonly setAfterDefeat: (afterDefeat: Plan['afterDefeat']) => Promise<StoreAnswer>;
  readonly dismissNotice: (noticeID: string) => Promise<StoreAnswer>;
  readonly writeName: (avatarID: string, name: string) => Promise<StoreAnswer>;
  readonly setOffline: (isOffline: boolean) => void;
  readonly askForNews: () => Promise<void>;
  readonly sendAll: () => Promise<{ readonly kind: 'sent' | 'no-answer' }>;
  readonly readStatus: () => DeviceStatus;
}

type Step = Extract<ChainLink, { kind: 'step' }>['step'];

type SavedEntry = Extract<ChainLink, { kind: 'entry' }>['entry'];

type Stated = SavedEntry['stated'];

export interface LostPlay {
  readonly fights: number;
  readonly playedMs: number;
}

export interface UnsentFight {
  readonly entryID: string;
  readonly playedMs: number;
}

interface ReturnOptions {
  readonly cold: true;
}

export interface PlayStore {
  // readies the store for this writer: play of an older format goes, and a newer one is left alone
  readonly open: () => Promise<{ readonly kind: Claimed }>;

  readonly writePaid: (input: PaidWrite) => Promise<StoreAnswer>;
  readonly writeAbsence: (from: PlayPoint, nowMs: number) => Promise<StoreAnswer>;
  readonly writeReturn: (
    from: PlayPoint,
    nowMs: number,
    options?: ReturnOptions,
  ) => Promise<StoreAnswer>;
  readonly acknowledgeCloses: (
    from: PlayPoint,
    displayedIDs: ReadonlyArray<string>,
  ) => Promise<StoreAnswer>;
  readonly readAccount: (accountID: string) => Promise<SavedAccount | undefined>;
  readonly readAvatar: (avatarID: string) => Promise<SavedAvatar | undefined>;
  readonly readAvatars: (accountID: string) => Promise<ReadonlyArray<SavedAvatar>>;
  readonly readRecords: (avatarID: string, keys: ReadonlyArray<RecordKey>) => Promise<RecordReader>;
  readonly readFacts: (avatarID: string, keys: ReadonlyArray<FactKey>) => Promise<FactReader>;
  readonly readContent: (contentVersion: string) => Promise<ContentDocument | undefined>;
  readonly readNodes: (avatarID: string) => Promise<ReadonlyArray<SavedNode>>;
  readonly readRights: (avatarID: string) => Promise<ReadonlyArray<SavedRight>>;

  // the rights that can go back to the game now
  readonly readDueRights: (avatarID: string) => Promise<ReadonlyArray<SavedRight>>;

  // the entries at these positions of the history, and none for one that isn't kept here
  readonly readEntries: (
    avatarID: string,
    positions: ReadonlyArray<number>,
  ) => Promise<ReadonlyArray<SavedEntry>>;

  readonly readSteps: (avatarID: string, openEntryID: string) => Promise<ReadonlyArray<Step>>;
  readonly hasStored: (target: SavedAvatar) => Promise<boolean>;

  // every link after that one is still here, so the avatar can send again from it
  readonly probeLinksAfter: (avatarID: string, linkID: string | null) => Promise<boolean>;
  readonly readUnsent: (avatarID: string) => Promise<ReadonlyArray<ChainLink>>;
  readonly readUnsentFights: (avatarID: string) => Promise<ReadonlyArray<UnsentFight>>;
  readonly readUnsentSummary: (accountID: string) => Promise<LostPlay>;
  readonly readNotices: (accountID: string) => Promise<ReadonlyArray<PlayNotice>>;

  readonly writeLinks: (
    from: PlayPoint & { readonly signInNumber?: number },
    write: LinksWrite,
  ) => Promise<StoreAnswer>;

  readonly writeName: (avatarID: string, name: string) => Promise<StoreAnswer>;

  readonly writePlan: (avatarID: string, historyID: string, plan: Plan) => Promise<StoreAnswer>;

  readonly writeReply: (write: ReplyWrite) => Promise<StoreAnswer>;

  readonly writeRight: (
    from: Pick<PlayPoint, 'avatarID' | 'historyID'>,
    change: RightChange,
  ) => Promise<StoreAnswer>;

  readonly writeBase: (from: PlayPoint | null, write: BaseWrite) => Promise<StoreAnswer>;

  readonly writeSignIn: (write: SignInWrite) => Promise<StoreAnswer>;

  readonly writeClock: (
    accountID: string,
    nowMs: number,
    tap?: PlayPoint & { readonly signInNumber: number },
  ) => Promise<StoreAnswer>;
  readonly writePlaying: (accountID: string, avatarID: string) => Promise<StoreAnswer>;
  readonly writeLeaving: (accountID: string) => Promise<StoreAnswer>;
  readonly writeFacts: (avatarID: string, facts: ReadonlyArray<Fact>) => Promise<StoreAnswer>;
  readonly writeContent: (contentVersion: string, content: ContentDocument) => Promise<StoreAnswer>;

  readonly removeHistory: (historyID: string, notice: PlayNotice | null) => Promise<StoreAnswer>;

  readonly removeAccount: (
    from: Pick<SavedAccount, 'accountID' | 'signInNumber'>,
    notices: ReadonlyArray<PlayNotice>,
  ) => Promise<StoreAnswer>;
  readonly removeSent: (beforeMs: number) => Promise<StoreAnswer>;
  readonly removeNotice: (noticeID: string) => Promise<StoreAnswer>;
}

// a node that the avatar has revealed, with what its history says of it, if anything
export interface SavedNode {
  readonly node: RevealedNode;
  readonly record: Json | undefined;
}

export interface StoreAnswer {
  readonly kind: 'cannot-save' | 'ended' | 'moved' | 'saved';
}

export interface PlayPoint {
  readonly generation?: number;
  readonly avatarID: string;
  readonly historyID: string;
  readonly lastLinkID: string | null;
}

export interface LinksWrite {
  readonly links: ReadonlyArray<ChainLink>;
  readonly nowMs: number;
  readonly play: SavedPlay;
  readonly puts: Stated['puts'];
  readonly rights?: RightUses;

  // time before the first link that the account doesn't cover, so no play fills it
  readonly skippedMs?: number;
}

export interface ReplyWrite {
  readonly generation?: number;
  readonly avatarID: string;
  readonly historyID: string;
  readonly reply: DeliverReply;
  readonly nowMs: number;
}

export interface BaseWrite {
  readonly identity: SavedIdentity;
  readonly play: SavedPlay;
  readonly sent: SavedSent;
  readonly timeLeftMs: number | null;
  readonly nowMs: number;
  readonly steps: ReadonlyArray<Step>;
  readonly records: Stated['puts'];
  readonly notices: ReadonlyArray<PlayNotice>;

  // what the game prepared for this history
  readonly gear?: ReadonlyArray<WearFact>;

  // the unsent entries that the game had stored after all
  readonly storedIDs?: ReadonlyArray<string>;
}

export interface SignInWrite {
  readonly accountID: string;
  readonly signInNumber: number;
  readonly timeLeftMs: number | null;
  readonly nowMs: number;
  readonly bases: ReadonlyArray<Omit<BaseWrite, 'nowMs' | 'timeLeftMs'>>;
  readonly kept: ReadonlyArray<{
    avatarID: string;
    historyID: string;
    lastStoredID: string | null;
  }>;
  readonly notices: ReadonlyArray<PlayNotice>;

  // the avatars that the game doesn't have
  readonly removed?: ReadonlyArray<string>;
}

export interface SavedAccount {
  readonly accountID: string;
  readonly signInNumber: number;
  readonly playingAvatarID: string | null;
  readonly timeLeftMs: number | null;
  readonly repliedAtMs: number;
  readonly undeliveredMs: number;
  readonly clockSeenMs: number;
  readonly isLeaving: boolean;
}

export interface PlayNotice {
  readonly id: string;
  readonly accountID: string;
  readonly avatarID: string | null;
  readonly reason: string;
  readonly lost: LostPlay | null;
}

export interface PaidWrite {
  readonly accountID: string;
  readonly avatarID: string;
  readonly historyID: string;
  readonly generation: number;
  readonly paidEntryIDs: ReadonlyArray<string>;
}

export interface SavedSummary {
  readonly absence: SavedAbsence | null;
  readonly generation: number;
  readonly closes: ReadonlyArray<SavedClose>;
}

interface SavedAbsence {
  readonly id: string;
  readonly fromMs: number;
  readonly cutoffMs: number | null;

  // the time away that the account doesn't cover, so nothing played in it
  readonly skippedMs: number;
}

export interface SavedClose {
  readonly entryID: string;
  readonly historyID: string;
  readonly position: number;
  readonly absenceID: string | null;
  readonly xp: number;
  readonly kills: number;
  readonly seen: boolean;
  readonly state: 'unsent' | 'stored' | 'paid' | 'lost';
}

export interface SavedAvatar {
  readonly summary: SavedSummary;
  readonly identity: SavedIdentity;
  readonly play: SavedPlay;
  readonly sent: SavedSent;
}

export interface SavedPlay {
  readonly lastLinkID: string | null;
  readonly tipEntryID: string | null;
  readonly openStage: {
    readonly entryID: string;
    readonly stageID?: string;
    readonly version: RulesVersion;
  } | null;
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

export interface Place {
  readonly position: number;
  readonly playedMs: number;
}

export interface AvatarRow {
  readonly avatar: SavedAvatar;
  readonly cutoffs: ReadonlyArray<{ readonly id: string; readonly cutoffMs: number }>;
  readonly origin: Place | null;
  readonly baseMs: number;
  readonly stored: Place;
  readonly tip: Place;
  readonly firstLink: number;
  readonly shiftMs: number;
  readonly steps: number;
  readonly lastStepMs: number;
  readonly rights: ReadonlyArray<SavedRight>;
}

export interface Meta {
  readonly sequence: number;
  readonly writer: number | null;

  // the format that the saved play means something in
  readonly playFormat: number;
}

export type PlayRow =
  | { readonly table: 'account'; readonly id: readonly [string]; readonly value: SavedAccount }
  | { readonly table: 'avatar'; readonly id: readonly [string]; readonly value: AvatarRow }
  | { readonly table: 'content'; readonly id: readonly [string]; readonly value: ContentDocument }
  | { readonly table: 'fact'; readonly id: readonly [string, string]; readonly value: Fact }
  | {
      readonly table: 'link';
      readonly id: readonly [string, number];
      readonly value: { readonly link: ChainLink; readonly savedAtMs: number };
    }
  | { readonly table: 'meta'; readonly id: readonly []; readonly value: Meta }
  | { readonly table: 'notice'; readonly id: readonly [string]; readonly value: PlayNotice }
  | { readonly table: 'place'; readonly id: readonly [string, string]; readonly value: Place }
  | { readonly table: 'record'; readonly id: readonly [string, string]; readonly value: Json }
  | { readonly table: 'step'; readonly id: readonly [string, number]; readonly value: Step };

export type PlayTable = PlayRow['table'];

export type PlaySelection =
  | { readonly table: PlayTable; readonly ids: ReadonlyArray<PlayRow['id']> }
  | {
      readonly table: PlayTable;
      readonly under: readonly [] | readonly [string];
      readonly after?: number | string;
      readonly limit?: number;
    };

export type PlayScope = ReadonlyArray<PlaySelection>;

export type PlayRows = ReadonlyArray<PlayRow>;

export interface PlayRead<Value> {
  readonly scope: PlayScope;
  readonly visit: (
    rows: PlayRows,
  ) => { readonly value: Value } | { readonly next: PlayRead<Value> };
}

export interface PlayStep {
  readonly scope: PlayScope;
  readonly decide: (rows: PlayRows) => PlayChange | null;
}

type PlayRemoval =
  | { readonly table: PlayTable; readonly ids: ReadonlyArray<PlayRow['id']> }
  | { readonly table: PlayTable; readonly under: readonly [string] };

interface PlayChange {
  readonly removes: ReadonlyArray<PlayRemoval>;
  readonly puts: ReadonlyArray<PlayRow>;
  readonly next: PlayStep | null;
}

export interface PlayStorage {
  readonly read: <Value>(read: PlayRead<Value>) => Promise<Value>;
  readonly change: (step: PlayStep, canCommit: () => boolean) => Promise<boolean>;
}

export interface Draft {
  readonly removes: Array<PlayRemoval>;
  readonly puts: Array<PlayRow>;
  next: PlayStep | null;
  meta: Meta;
}

export type Answer = StoreAnswer['kind'];

// a newer app saved play that this one can't read
export type Claimed = Answer | 'newer';

export interface Run {
  network: Promise<void>;
  gearNetwork: Promise<void>;
  catchUpFrom: number | null;

  // the last time that a turn left nothing to play. An open fight's saved time is where it began
  reached: { readonly avatarID: string; readonly atMs: number } | null;
  readonly frames: FrameFeed;
  readonly game: GameClient;
  readonly writer: ReturnType<typeof createDeviceWriter>;
  readonly accountID: string;
  readonly deviceID: string;
  readonly signal: AbortSignal;
  readonly stopped: Promise<void>;

  // a sign-in that the game hasn't answered yet, which goes before any delivery
  isSignInDue: boolean;

  // the game refused the session since the last sign-in began
  isSessionOver: boolean;
  readonly askToSignIn: () => void;
  readonly askToUpdate: () => void;
  readonly setOffline: (isOffline: boolean) => void;
  playsUntilMs: number | null;
  readonly stop: () => void;
  wake: () => void;
  notify: () => void;
}

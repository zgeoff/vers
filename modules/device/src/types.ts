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
  FactKey,
  FactReader,
  RecordKey,
  RecordReader,
  RefusalReason,
  RevealedNode,
  Rules,
} from '@vers/rules';
import type { createDeviceWriter } from './create-device-writer';

type StageSnapshot = ReturnType<ReturnType<Rules['createStage']>['readSnapshot']>;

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
  readonly app: AppUpdater;
  readonly clock: Clock;
  readonly faults: FaultReporter;
  readonly game: GameClient;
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

export interface WriterLock {
  readonly runAsWriter: (signal: AbortSignal, run: () => Promise<void>) => Promise<void>;
}

export interface SessionSource {
  readonly readSession: () => Promise<{
    accountID: string;
    deviceID: string;
    isCurrent: () => boolean;
  } | null>;
}

export interface WakeSource {
  readonly subscribe: (onWake: () => void) => () => void;
}

export interface ScreenFeed {
  readonly publishChange: (avatarID: string) => void;
  readonly publishFrame: (avatarID: string, frame: StageSnapshot) => void;
  readonly publishStatus: (status: DeviceStatus) => void;
}

export interface FaultReporter {
  readonly recordFault: (fault: DeviceFault) => void;
}

export type DeviceFault =
  | { readonly kind: 'cannot-save'; readonly cause: unknown }
  | { readonly kind: 'step-differs'; readonly openEntryID: string; readonly version: number };

export interface AppUpdater {
  readonly requestUpdate: () => void;
}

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

export interface Device {
  readonly writeAbsence: PlayStore['writeAbsence'];
  readonly writeReturn: (from: PlayPoint, nowMs: number) => Promise<StoreAnswer>;
  readonly acknowledgeCloses: PlayStore['acknowledgeCloses'];
  readonly run: (signal: AbortSignal) => Promise<void>;
  readonly signIn: () => Promise<
    | { readonly kind: 'signed-in' | 'later-sign-in-won' }
    | { readonly kind: 'stopped'; readonly reason: DeviceRefusal | 'cannot-save' }
  >;
  readonly chooseAvatar: (
    avatarID: string,
  ) => Promise<
    { readonly kind: 'chosen' } | { readonly kind: 'refused'; readonly reason: DeviceRefusal }
  >;
  readonly startStage: (tap: StartTap) => Promise<TapAnswer>;
  readonly leaveStage: (tap: LeaveTap) => Promise<TapAnswer>;
  readonly setAfterDefeat: (afterDefeat: Plan['afterDefeat']) => Promise<void>;
  readonly dismissNotice: (noticeID: string) => Promise<void>;
  readonly askForNews: () => Promise<void>;
  readonly sendAll: () => Promise<{ readonly kind: 'sent' | 'no-answer' }>;
  readonly finishForUpdate: () => Promise<{ readonly kind: 'finished' }>;
  readonly readStatus: () => DeviceStatus;
}

type Step = Extract<ChainLink, { kind: 'step' }>['step'];

type Stated = Extract<ChainLink, { kind: 'entry' }>['entry']['stated'];

export interface LostPlay {
  readonly fights: number;
  readonly playedMs: number;
}

interface ReturnOptions {
  readonly cold: true;
}

export interface PlayStore {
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

  readonly readSteps: (avatarID: string, openEntryID: string) => Promise<ReadonlyArray<Step>>;
  readonly hasStored: (target: SavedAvatar) => Promise<boolean>;
  readonly readUnsent: (avatarID: string) => Promise<ReadonlyArray<ChainLink>>;
  readonly readUnsentSummary: (accountID: string) => Promise<LostPlay>;
  readonly readNotices: (accountID: string) => Promise<ReadonlyArray<PlayNotice>>;

  readonly writeLinks: (
    from: PlayPoint & { readonly signInNumber?: number },
    write: LinksWrite,
  ) => Promise<StoreAnswer>;

  readonly writePlan: (avatarID: string, historyID: string, plan: Plan) => Promise<StoreAnswer>;

  readonly writeReply: (write: ReplyWrite) => Promise<StoreAnswer>;

  readonly writeBase: (from: PlayPoint | null, write: BaseWrite) => Promise<StoreAnswer>;

  readonly writeSignIn: (write: SignInWrite) => Promise<StoreAnswer>;

  readonly writeClock: (
    accountID: string,
    nowMs: number,
    tap?: PlayPoint & { readonly signInNumber: number },
  ) => Promise<StoreAnswer>;
  readonly writePlaying: (accountID: string, avatarID: string) => Promise<StoreAnswer>;
  readonly writeLeaving: (accountID: string) => Promise<StoreAnswer>;
  readonly writeFacts: (
    avatarID: string,
    facts: ReadonlyArray<RevealedNode>,
  ) => Promise<StoreAnswer>;
  readonly writeContent: (contentVersion: string, content: ContentDocument) => Promise<StoreAnswer>;

  readonly removeHistory: (historyID: string, notice: PlayNotice | null) => Promise<StoreAnswer>;

  readonly removeAccount: (
    from: Pick<SavedAccount, 'accountID' | 'signInNumber'>,
    notices: ReadonlyArray<PlayNotice>,
  ) => Promise<StoreAnswer>;
  readonly removeSent: (beforeMs: number) => Promise<StoreAnswer>;
  readonly removeNotice: (noticeID: string) => Promise<StoreAnswer>;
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
  readonly absence: { readonly id: string; readonly cutoffMs: number | null } | null;
  readonly generation: number;
  readonly closes: ReadonlyArray<SavedClose>;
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

export interface RulesFiles {
  readonly prepare: (
    version: RulesVersion,
  ) => Promise<{ readonly kind: 'not-available' | 'ready' }>;
  readonly load: (versionNumber: number) => Promise<LoadedRules>;
}

export type LoadedRules =
  | { readonly kind: 'loaded'; readonly rules: Rules }
  | { readonly kind: 'not-here' };

export type Mutable<T> = { -readonly [K in keyof T]: T[K] };

export type Account = Mutable<SavedAccount>;

export interface Row {
  cutoffs: Array<{ id: string; cutoffMs: number }>;
  avatar: Mutable<SavedAvatar>;
  links: Array<{ link: ChainLink; position: number; atMs: number }>;
  positions: Map<string | null, { position: number; playedMs: number }>;
  stored: number;
  tip: number;
  totalMs: number;
  steps: Array<Step>;
  records: Map<string, Json>;
  facts: Map<string, RevealedNode>;
}

export interface State {
  accounts: Map<string, Account>;
  rows: Map<string, Row>;
  notices: Map<string, PlayNotice>;
  content: Map<string, ContentDocument>;
  sequence: number;
}

export type Answer = StoreAnswer['kind'];

export interface Run {
  network: Promise<void>;
  catchUpFrom: number | null;
  readonly writer: ReturnType<typeof createDeviceWriter>;
  readonly accountID: string;
  readonly deviceID: string;
  readonly signal: AbortSignal;
  readonly stopped: Promise<void>;
  finishing: boolean;
  wake: () => void;
  notify: () => void;
}

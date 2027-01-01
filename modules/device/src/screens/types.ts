import type { Json } from '@vers/canonical-json';
import type { FactReader, RecordReader, Slot, StatContent, WearFact, WornItems } from '@vers/rules';
import type { FightNews } from '../play/types';
import type {
  Device,
  DeviceStatus,
  LeaveTap,
  LostPlay,
  PlayNotice,
  SavedAvatar,
  SavedIdentity,
  ShownStage,
  StartTap,
  StoreAnswer,
  TapAnswer,
} from '../types';

export type WatchedItem =
  | { readonly kind: 'status'; readonly status: DeviceStatus }
  | { readonly kind: 'changed' }
  | ({ readonly kind: 'frame' } & ShownStage)
  | FightNews;

export interface ListedAvatar extends Pick<SavedIdentity, 'avatarID' | 'name' | 'way'> {
  // null until a rules file that can read the avatar is saved here
  readonly level: number | null;
}

export interface ShownLevelUps {
  readonly absenceID: string;
  readonly count: number;
}

export interface ShownAvatar extends Omit<SavedAvatar, 'sent' | 'summary'> {
  readonly sent: Omit<SavedAvatar['sent'], 'news'> & {
    // the newest entry that the game has paid or refused, which moves each time that it does
    readonly settledID: string | null;
  };

  // levelUps has each time away that the player hasn't been told of, unless it can't be worked out
  readonly summary: SavedAvatar['summary'] & { readonly levelUps: ReadonlyArray<ShownLevelUps> };
  readonly gear: ShownGear;

  // null until a rules file and its content are saved here
  readonly build: Json;
}

export interface ShownContent {
  readonly contentVersion: string;
  readonly activityIDs: ReadonlyArray<string>;
  readonly titles: ReadonlyArray<ShownTitle>;
  readonly stats: ReadonlyArray<ShownStat>;
  readonly skills: ReadonlyArray<ShownSkill>;
  readonly slots: ReadonlyArray<ShownSlot>;
}

interface ShownStat extends Pick<StatContent, 'title' | 'unit'> {
  readonly stat: string;
}

interface ShownSkill {
  readonly skillID: string;
  readonly title: string;
  readonly leastMilli: number;
  readonly mostMilli: number;
  readonly attackMs: number;
}

interface ShownSlot {
  readonly slot: Slot;
  readonly title: string;

  // the classes of item that it takes
  readonly takes: ReadonlyArray<string>;
}

interface ShownGear {
  // the item in each slot. An empty slot has no key
  readonly worn: WornItems;

  // null until the avatar's first choice
  readonly skillID: string | null;

  // the items that can go on with no connection, the worn ones among them
  readonly ready: ReadonlyArray<Pick<WearFact, 'class' | 'lines'> & { readonly itemID: string }>;
}

interface ShownTitle {
  readonly kind: 'affix' | 'base' | 'counted' | 'enemy' | 'rarity';
  readonly name: string;
  readonly title: string;
}

export interface SavedGear {
  readonly shown: ShownGear;
  readonly facts: FactReader;
  readonly records: RecordReader;
}

export interface ShownNode {
  readonly nodeID: string;
  readonly node: Json;
  readonly isCleared: boolean;
  readonly canStart: boolean;
}

interface SeenCloses {
  readonly avatarID: string;
  readonly historyID: string;
  readonly displayedIDs: ReadonlyArray<string>;
}

// what a sign-out would lose, and of whom. The player's yes names the same account
interface UnsentPlay extends LostPlay {
  readonly accountID: string | null;
}

interface AvatarInput {
  readonly avatarID: string;
}

interface VisibleInput {
  readonly visible: boolean;
}

interface AfterDefeatInput {
  readonly afterDefeat: Parameters<Device['setAfterDefeat']>[0];
}

interface WatchInput {
  // a page with no avatar hears the device's status alone
  readonly avatarID: string | null;
}

interface NoticeInput {
  readonly noticeID: string;
}

// what a page may ask of the device, as plain data in both directions
export interface PageCalls {
  readonly watch: (input: WatchInput, signal?: AbortSignal) => AsyncGenerator<WatchedItem>;
  readonly listAvatars: () => Promise<ReadonlyArray<ListedAvatar>>;
  readonly readAvatar: (input: AvatarInput) => Promise<ShownAvatar | null>;
  readonly readContent: (input: AvatarInput) => Promise<ShownContent | null>;
  readonly readMap: (input: AvatarInput) => Promise<ReadonlyArray<ShownNode>>;
  readonly readNotices: () => Promise<ReadonlyArray<PlayNotice>>;
  readonly readUnsent: () => Promise<UnsentPlay>;
  readonly setVisible: (input: VisibleInput) => Promise<void>;
  readonly chooseAvatar: (input: AvatarInput) => ReturnType<Device['chooseAvatar']>;
  readonly startStage: (input: StartTap) => Promise<TapAnswer>;
  readonly leaveStage: (input: LeaveTap) => Promise<TapAnswer>;
  readonly writeChoice: Device['writeChoice'];
  readonly prepareGear: Device['prepareGear'];
  readonly releaseGear: Device['releaseGear'];
  readonly setAfterDefeat: (input: AfterDefeatInput) => Promise<StoreAnswer>;
  readonly signIn: Device['signIn'];
  readonly signOut: Device['signOut'];
  readonly sendAll: Device['sendAll'];
  readonly askForNews: Device['askForNews'];
  readonly acknowledgeCloses: (input: SeenCloses) => Promise<StoreAnswer>;
  readonly dismissNotice: (input: NoticeInput) => Promise<StoreAnswer>;

  // not a page's own calls. What the game answers to a screen ends in them
  readonly writeName: Device['writeName'];
  readonly setOffline: Device['setOffline'];
}

export interface Page {
  readonly calls: PageCalls;

  // its port is gone, so it counts as hidden and its watches end
  readonly close: () => void;
}

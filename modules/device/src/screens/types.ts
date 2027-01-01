import type { Json } from '@vers/canonical-json';
import type { FactReader, RecordReader, Slot } from '@vers/rules';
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
  | ({ readonly kind: 'frame' } & ShownStage);

export interface ListedAvatar extends Pick<SavedIdentity, 'avatarID' | 'name' | 'way'> {
  // null until a rules file that can read the avatar is saved here
  readonly level: number | null;
}

export interface ShownAvatar extends Omit<SavedAvatar, 'sent'> {
  readonly sent: Omit<SavedAvatar['sent'], 'news'>;

  // null until a rules file and its content are saved here
  readonly build: Json;
}

export interface ShownContent {
  readonly contentVersion: string;
  readonly activityIDs: ReadonlyArray<string>;
  readonly titles: ReadonlyArray<ShownTitle>;
}

interface ShownTitle {
  readonly kind: 'base' | 'counted' | 'enemy' | 'rarity';
  readonly name: string;
  readonly title: string;
}

export interface SavedGear {
  readonly worn: Readonly<Record<Slot, string | null>>;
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

interface NoticeInput {
  readonly noticeID: string;
}

// what a page may ask of the device, as plain data in both directions
export interface PageCalls {
  readonly watch: (input: AvatarInput, signal?: AbortSignal) => AsyncGenerator<WatchedItem>;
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
  readonly setAfterDefeat: (input: AfterDefeatInput) => Promise<StoreAnswer>;
  readonly signIn: Device['signIn'];
  readonly signOut: Device['signOut'];
  readonly sendAll: Device['sendAll'];
  readonly askForNews: Device['askForNews'];
  readonly acknowledgeCloses: (input: SeenCloses) => Promise<StoreAnswer>;
  readonly dismissNotice: (input: NoticeInput) => Promise<StoreAnswer>;
}

export interface Page {
  readonly calls: PageCalls;

  // its port is gone, so it counts as hidden and its watches end
  readonly close: () => void;
}

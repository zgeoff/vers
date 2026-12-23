export type DeviceName = 'laptop' | 'phone';

// What a player can do, and what can happen to them. An implementation decides how the game works
// underneath: nothing here names how play is stored, sent, checked or paid for.
export interface PlayWorld {
  readonly breakStorage: (device: DeviceName) => Promise<void>;
  readonly chooseAutoRetry: (device: DeviceName, isOn: boolean) => Promise<void>;
  readonly clearStorage: (device: DeviceName) => Promise<void>;
  readonly closeTab: (device: DeviceName) => Promise<void>;

  // the tab dies part-way through its work, once it has saved this many more times
  readonly crashTabAfterSaves: (device: DeviceName, saves: number) => Promise<void>;

  // the player closes the messages on screen
  readonly dismissNotices: (device: DeviceName) => Promise<void>;
  readonly dropConnection: (device: DeviceName) => Promise<void>;

  // a cheat: the next fight progress this device sends claims XP the fight never gave
  readonly inflateNextDelivery: (device: DeviceName) => Promise<void>;

  // the next request reaches the game, and its answer never comes back
  readonly loseNextReply: (device: DeviceName) => Promise<void>;
  readonly openTab: (device: DeviceName) => Promise<void>;
  readonly passTime: (durationMs: number) => Promise<void>;
  readonly readDevice: (device: DeviceName) => Promise<DeviceView>;
  readonly readPlay: () => Promise<PlayRecord>;
  readonly readPlayer: () => Promise<PlayerRecord>;
  readonly readTrace: () => ReadonlyArray<string>;
  readonly remove: () => Promise<void>;
  readonly restoreConnection: (device: DeviceName) => Promise<void>;

  // the game checks and pays for everything it has received so far
  readonly settle: () => Promise<void>;

  // the game checks and pays for the next thing in line
  readonly settleOne: () => Promise<void>;
  readonly signIn: (device: DeviceName) => Promise<void>;
  readonly signOut: (device: DeviceName) => Promise<void>;
  readonly startFight: (device: DeviceName, place: number) => Promise<void>;
  readonly stopFight: (device: DeviceName) => Promise<void>;
}

export interface DeviceView {
  readonly fightingAt: null | string;
  readonly isOpen: boolean;
  readonly isSignedIn: boolean;

  // the XP the device believed the player had as its latest fight started
  readonly knownXP: null | number;

  // what the device told the player about their play, since they last closed its messages
  readonly notices: ReadonlyArray<DeviceNotice>;
  readonly undeliveredFights: number;
}

export type DeviceNotice =
  | 'cannot-save'
  | 'offline-limit-near'
  | 'offline-limit-reached'
  | 'play-refused'
  | 'playing-elsewhere';

export interface PlayerRecord {
  readonly clearedPlaces: ReadonlyArray<string>;
  readonly heldFights: ReadonlyArray<string>;
  readonly items: ReadonlyArray<string>;
  readonly level: number;
  readonly rejectedFights: ReadonlyArray<string>;
  readonly xp: number;
}

// the honest play that the devices know of
export interface PlayRecord {
  // what the game answered that it has, or stored before its answer was lost, is worth this much
  readonly deliveredClears: ReadonlyArray<string>;
  readonly deliveredFights: number;
  readonly deliveredItems: number;
  readonly deliveredXP: number;

  // how long the fights ran for, over the play the game has and the play still waiting on a device
  readonly keptPlayMs: number;

  // the fights that the player lost, over that same play
  readonly lostFights: number;

  // fights that a device saved and the game never got in full, though the player never gave them up
  // by signing out, signing in elsewhere or clearing the device
  readonly missingFights: ReadonlyArray<string>;
}

export type Step =
  | { readonly device: DeviceName; readonly isOn: boolean; readonly kind: 'choose-auto-retry' }
  | { readonly device: DeviceName; readonly kind: 'close-tab' }
  | { readonly device: DeviceName; readonly kind: 'crash-tab'; readonly saves: number }
  | { readonly device: DeviceName; readonly kind: 'drop-connection' }
  | { readonly device: DeviceName; readonly kind: 'lose-reply' }
  | { readonly device: DeviceName; readonly kind: 'open-tab' }
  | { readonly device: DeviceName; readonly kind: 'restore-connection' }
  | { readonly device: DeviceName; readonly kind: 'sign-in' }
  | { readonly device: DeviceName; readonly kind: 'sign-out' }
  | { readonly device: DeviceName; readonly kind: 'start-fight'; readonly place: number }
  | { readonly device: DeviceName; readonly kind: 'stop-fight' }
  | { readonly durationMs: number; readonly kind: 'pass-time' }
  | { readonly kind: 'settle' }
  | { readonly kind: 'settle-one' };

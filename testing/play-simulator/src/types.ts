export type DeviceName = 'laptop' | 'phone';

// What a player can do, and what can happen to them. An implementation decides how the game works
// underneath: nothing here names how play is stored, sent, checked or paid for.
export interface PlayWorld {
  // a service that the game needs to judge or start a fight stops answering
  readonly breakService: () => Promise<void>;
  readonly breakStorage: (device: DeviceName) => Promise<void>;

  // the player changes what their own device sends, once, the next time the trick fits
  readonly cheat: (device: DeviceName, trick: Trick) => Promise<void>;
  readonly chooseAutoRetry: (device: DeviceName, isOn: boolean) => Promise<void>;

  // the rules that a fight began under come out differently when that fight is played again
  readonly changePastRules: () => Promise<void>;

  // picks who to play next, which a tab does once it is opened after this
  readonly chooseCharacter: (device: DeviceName, character: Character) => Promise<CharacterAnswer>;

  // the game clears out what it no longer needs of the fights it has paid for
  readonly cleanUp: () => Promise<void>;
  readonly clearStorage: (device: DeviceName) => Promise<void>;
  readonly closeTab: (device: DeviceName) => Promise<void>;

  // what was set up to happen next and never did
  readonly collectUnspent: () => ReadonlyArray<string>;

  // the tab dies part-way through its work, once it has saved this many more times
  readonly crashTabAfterSaves: (device: DeviceName, saves: number) => Promise<void>;

  // the player closes the messages on screen
  readonly dismissNotices: (device: DeviceName) => Promise<void>;
  readonly dropConnection: (device: DeviceName) => Promise<void>;

  // deletes a character on a page outside the game, which its tabs don't hear of
  readonly removeCharacter: (character: Character) => Promise<void>;

  // the game takes no more play from tabs that were opened before the update
  readonly endOldRules: () => Promise<void>;

  // the game starts to check the next fight, and that check fails this many of its own steps into it
  readonly failNextCheck: (steps: number) => Promise<void>;

  // the stalled work goes on to its end
  readonly finishStalled: () => Promise<void>;

  // the game can't judge the next fight in line, so it neither pays for it nor turns it down
  readonly holdNextFight: () => Promise<void>;

  // the device asks for every place it can see, and for one that it can't
  readonly lookBeyondMap: (device: DeviceName) => Promise<MapAnswer>;

  // the next request reaches the game, and its answer never comes back
  readonly loseNextReply: (device: DeviceName) => Promise<void>;

  // another player's device goes after this player's latest fight
  readonly meddle: (meddling: Meddling) => Promise<MeddlingAnswer>;
  readonly openTab: (device: DeviceName) => Promise<void>;
  readonly passTime: (durationMs: number) => Promise<void>;

  // the device plays on for longer than the time that has really gone by
  readonly playAhead: (device: DeviceName, durationMs: number) => Promise<void>;
  readonly readDevice: (device: DeviceName) => Promise<DeviceView>;
  readonly readPlay: () => Promise<PlayRecord>;
  readonly readPlayer: (character?: Character) => Promise<PlayerRecord>;
  readonly readTrace: () => ReadonlyArray<string>;

  // the game turns away the next fight this device starts, however often the device sends it
  readonly refuseNextFight: (device: DeviceName) => Promise<void>;
  readonly releaseHeldFights: () => Promise<void>;
  readonly remove: () => Promise<void>;

  // the next fight this device starts reaches the game twice, and the device hears the second answer
  readonly repeatNextStart: (device: DeviceName) => Promise<void>;

  // the game replaces the secrets that decide enemies and loot, for every place
  readonly replaceSecrets: () => Promise<void>;

  // puts the account back to how it was when it was new, and keeps its characters
  readonly resetAccount: () => Promise<void>;

  // the server stops and starts again, and forgets all that it didn't save
  readonly restartServer: () => Promise<void>;
  readonly restoreConnection: (device: DeviceName) => Promise<void>;
  readonly restoreService: () => Promise<void>;

  // the server goes back to the copy it kept
  readonly rollBack: () => Promise<void>;

  // the game keeps a copy of all that it has, once
  readonly keepCopy: () => Promise<void>;

  // the game checks and pays for everything it has received so far
  readonly settle: () => Promise<void>;

  // the game checks and pays for the next thing in line
  readonly settleOne: () => Promise<CheckAnswer>;

  // the fights that still wait to be checked count as begun under the newest rules
  readonly judgeByNewestRules: () => Promise<void>;

  // which start of the server last checked any play, where the first one is 1
  readonly readCheckingServer: () => number;
  readonly signIn: (device: DeviceName) => Promise<void>;

  // someone else signs in on this device with an account of their own, in place of the player
  readonly signInGuest: (device: DeviceName) => Promise<void>;
  readonly signOut: (device: DeviceName) => Promise<void>;

  // new rules and new loot, which a tab has only once it is opened after this
  readonly shipUpdate: (part: UpdatePart) => Promise<void>;

  // what the game remembers of the fights it has checked in part goes wrong
  readonly spoilUnfinishedChecks: () => Promise<void>;

  // the game starts to check the next fight, and stops this many of its own steps into it
  readonly stallNextCheck: (steps: number) => Promise<void>;

  // the game stops this many of its own steps into what this device asks of it next
  readonly stallNextRequest: (device: DeviceName, steps: number) => Promise<void>;
  readonly startFight: (device: DeviceName, place: number) => Promise<void>;

  // the device starts a fight at a place it can see, but that no cleared place leads to
  readonly startFightOutOfReach: (device: DeviceName) => Promise<void>;
  readonly stopFight: (device: DeviceName) => Promise<void>;

  // the next request comes back unread
  readonly turnAwayNext: (device: DeviceName, reason: TurnedAway) => Promise<void>;
}

// 'check-again' means that the game got an answer it didn't trust, so it paid and refused nothing
export type CheckAnswer =
  | 'check-again'
  | 'failed'
  | 'held'
  | 'nothing-to-check'
  | 'paid'
  | 'refused';

// a player has both on one account
export type Character = 'main' | 'spare';

export type CharacterAnswer =
  | { readonly kind: 'chosen' }
  | { readonly kind: 'refused'; readonly playing: Character };

// 'tabs' is an update that new tabs get before the server knows it
export type UpdatePart = 'everything' | 'tabs';

export type TurnedAway = 'busy' | 'down';

export type Trick = DeliveryTrick | StartTrick;

// Changing a fight leaves all of its figures in agreement with each other, so only playing it again
// shows that it never went that way.
export type DeliveryTrick =
  | 'change-fight'
  | 'claim-extra-item'
  | 'claim-extra-xp'
  | 'claim-fractional-xp'
  | 'claim-huge-xp'
  | 'claim-text-xp'
  | 'leave-out-final-reward'
  | 'play-past-the-end';

export type StartTrick =
  | 'change-enemy'
  | 'change-luck'
  | 'claim-more-strength'
  | 'follow-next-fight';

// what another player's device asks for, about a fight that isn't theirs
export type Meddling = 'add-play' | 'read-progress' | 'reuse-fight' | 'stop-fight';

export type MeddlingAnswer = 'answered' | 'no-such-fight' | 'refused';

export interface MapAnswer {
  readonly asked: ReadonlyArray<string>;

  // each place that came back, with what decides the fights there
  readonly shown: ReadonlyArray<string>;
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
  | 'cannot-catch-up'
  | 'cannot-save'
  | 'offline-limit-near'
  | 'offline-limit-reached'
  | 'other-character-playing'
  | 'play-refused'
  | 'playing-elsewhere'
  | 'reload-needed';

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
  readonly deliveredPlayMs: number;

  // each fight that the player won, a second win at the same place included
  readonly deliveredWins: number;
  readonly deliveredXP: number;

  // how long the fights ran for, over the play the game has and the play still waiting on a device
  readonly keptPlayMs: number;

  // the fights that the player lost, over that same play
  readonly lostFights: number;

  // fights that a device saved and the game never got in full, though the player never gave them up
  // by signing out, signing in elsewhere or clearing the device
  readonly missingFights: ReadonlyArray<string>;

  // the steps that the game stored and no device played
  readonly unplayedSteps: number;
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

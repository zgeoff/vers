import type { DeviceLink, DeviceRefusal } from '@vers/device-contract';
import type { ProductEvent } from '@vers/product-events';
import type { Clock } from '@zgeoff/std';
import type { GameAddressSource } from '../address/types';

export type { DeviceRefusal, FrameItem } from '@vers/device-contract';

// waiting until the device has answered for the avatar that the page shows
export type AvatarChoice = DeviceRefusal | 'chosen' | 'waiting';

// one object until it changes
export interface CopyState {
  // whether all of this version is on the device
  readonly isSaved: boolean;

  // whether a newer version waits for the player to open it
  readonly hasUpdate: boolean;
}

// Whether the browser agreed to keep what this device saves. It may clear a best effort when it is
// short of space.
export type StorageAnswer = 'best-effort' | 'kept' | 'not-offered';

// What an app hands to the game when it mounts it. Nothing past the app's start file asks which app
// or which kind of avatar filled these in.
export interface GameParts {
  readonly device: DeviceLink;
  readonly address: GameAddressSource;
  readonly clock: Clock;

  // the avatar that was chosen last, kept on this device
  readonly choice: {
    readonly read: () => string | null;
    readonly write: (avatarID: string | null) => void;
  };

  // Takes the player to where they sign in. False when no connection leads there, and the game stays.
  readonly openSignIn: () => Promise<boolean>;

  // takes the player to where they manage their account, as openSignIn does
  readonly openAccount: () => Promise<boolean>;

  // the account that the player asked to log out outside the game. Only the first call answers it
  readonly takeSignOut: () => string | null;

  // Ends the app's own session of this account, once the device has left it, and takes the player out
  // of the game. False when the session goes on.
  readonly endSession: (accountID: string) => Promise<boolean>;

  // the game itself, as this device keeps it to open with no connection
  readonly copy: {
    readonly read: () => CopyState;
    readonly subscribe: (onChange: () => void) => () => void;

    // opens the newest version that this device can get, in place of this one
    readonly update: () => void;
  };

  readonly readStorage: () => Promise<StorageAnswer>;

  // off leaves the 3D scene out, and every screen works without it
  readonly scene: 'off' | 'on';

  // tells whoever runs the app about a bug
  readonly recordFault: (cause: unknown) => void;

  // tells whoever runs the app what the player did, once it has happened
  readonly recordEvent: (event: GameEvent) => void;
}

// a new avatar ends the way in from the site, and counts there
export type GameEvent = ProductEvent | { readonly name: 'avatar_created' };

// how far the player's own sign-out has come. The device leaves the account, and the app then ends its
// own session.
export interface SignOutEnd {
  readonly accountID: string;
  readonly step: 'ending' | 'failed' | 'leaving';
}

// a fight of this kind, on this node of the map
export interface AskedRun {
  readonly nodeID: string;
  readonly activityID: string;
}

// where the avatar is on the map, from its save alone
export interface CurrentRun extends AskedRun {
  // null between two fights of a repeat
  readonly stageID: string | null;
}

// a hit that took life, while its number floats over the fight
export interface ShownHit {
  readonly id: string;
  readonly stageID: string;
  readonly atMs: number;
  readonly to: string;

  // the effect that took the life, or null for the hit of a skill
  readonly effect: string | null;
  readonly lostMilli: number;

  // its place beside the other hits on the same fighter
  readonly lane: number;
}

// one swing of a fighter, from when it began until it lands
export interface Swing {
  readonly readyAtMs: number;
  readonly intervalMs: number;
}

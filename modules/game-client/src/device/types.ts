import type { DeviceLink, DeviceOutputs, ShownItem } from '@vers/device-contract';
import type { GameAddressSource } from '../address/types';

export type FrameItem = Extract<ShownItem, { kind: 'frame' }>;

export type DeviceRefusal = Extract<DeviceOutputs['startStage'], { kind: 'refused' }>['reason'];

// waiting until the device has answered for the avatar that the page shows
export type AvatarChoice = DeviceRefusal | 'chosen' | 'waiting';

// What an app hands to the game when it mounts it. Nothing past the app's start file asks which app
// or which kind of avatar filled these in.
export interface GameParts {
  readonly device: DeviceLink;
  readonly address: GameAddressSource;

  // the avatar that was chosen last, kept on this device
  readonly choice: {
    readonly read: () => string | null;
    readonly write: (avatarID: string | null) => void;
  };

  // takes the player to where they sign in
  readonly openSignIn: () => void;

  // takes the player to where they manage their account
  readonly openAccount: () => void;

  // Ends the app's own session of this account, once the device has left it, and takes the player out
  // of the game. False when the session goes on.
  readonly endSession: (accountID: string) => Promise<boolean>;

  // tells whoever runs the app about a bug
  readonly recordFault: (cause: unknown) => void;
}

// how far the player's own sign-out has come. The device leaves the account, and the app then ends its
// own session.
export interface SignOutEnd {
  readonly accountID: string;
  readonly step: 'ending' | 'failed' | 'leaving';
}

// where the avatar is on the map, from its save alone
export interface CurrentRun {
  readonly nodeID: string;

  // null between two fights of a repeat
  readonly stageID: string | null;
}

// a hit that took life, while its number floats over the fight
export interface ShownHit {
  readonly id: string;
  readonly stageID: string;
  readonly atMs: number;
  readonly to: string;
  readonly lostMilli: number;

  // its place beside the other hits on the same fighter
  readonly lane: number;
}

// one swing of a fighter, from when it began until it lands
export interface Swing {
  readonly readyAtMs: number;
  readonly intervalMs: number;
}

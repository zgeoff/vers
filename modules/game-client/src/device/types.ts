import type { DeviceLink, DeviceOutputs, ShownItem } from '@vers/device-contract';
import type { GameAddressSource } from '../address/types';

export type FrameItem = Extract<ShownItem, { kind: 'frame' }>;

export type TapAnswer = DeviceOutputs['startStage'];

export type DeviceRefusal = Extract<TapAnswer, { kind: 'refused' }>['reason'];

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
}

// where the avatar is on the map, from its save alone
export interface CurrentRun {
  readonly nodeID: string;

  // null between two fights of a repeat
  readonly stageID: string | null;
}

// one swing of a fighter, from when it began until it lands
export interface Swing {
  readonly readyAtMs: number;
  readonly intervalMs: number;
}

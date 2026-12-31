import type { ShownStatus } from '@vers/device-contract';
import { create } from 'zustand';
import type { DeviceRefusal, FrameItem } from '../types';
import type { Swings } from './update-swings';

interface PlayState {
  readonly activeAvatarID: string | null;

  // why the device doesn't play the active avatar yet, null once it does
  readonly choiceRefusal: DeviceRefusal | null;

  // null until the device has said it
  readonly status: ShownStatus | null;

  // the last frame that the device sent for the active avatar
  readonly watched: FrameItem | null;

  // the swing that each fighter of that frame is in
  readonly swings: Swings;

  // the node whose fight the player has already been taken to
  readonly engagedNodeID: string | null;
}

export const usePlayStore = create<PlayState>()(() => ({
  activeAvatarID: null,
  choiceRefusal: null,
  status: null,
  watched: null,
  swings: new Map(),
  engagedNodeID: null,
}));

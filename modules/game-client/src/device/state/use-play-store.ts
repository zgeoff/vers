import type { ShownStatus } from '@vers/device-contract';
import { create } from 'zustand';
import type { AvatarChoice, FrameItem, ShownHit, SignOutEnd } from '../types';
import type { Swings } from './update-swings';

interface PlayState {
  readonly activeAvatarID: string | null;

  // what the device last said about playing the active avatar
  readonly choice: AvatarChoice;

  // null until the device has said it
  readonly status: ShownStatus | null;

  // when the catch-up began whose news the player has closed
  readonly closedCatchUpMs: number | null;

  // whether play has ended on this device since the page opened, as after a takeover
  readonly hasLeft: boolean;

  // the last frame that the device sent for the active avatar
  readonly watched: FrameItem | null;

  // the swing that each fighter of that frame is in
  readonly swings: Swings;

  // the node of each fight that ended in front of the player, by the entry that closed it
  readonly closedAt: ReadonlyMap<string, string>;

  // the hits whose numbers float over that frame
  readonly hits: ReadonlyArray<ShownHit>;

  // the node where the player asked for a fight that hasn't begun, which no step back does
  readonly startNodeID: string | null;

  // the node whose fight the player has already been taken to
  readonly engagedNodeID: string | null;

  // null unless the player is signing out
  readonly signOut: SignOutEnd | null;
}

export const usePlayStore = create<PlayState>()(() => ({
  activeAvatarID: null,
  choice: 'waiting',
  status: null,
  closedCatchUpMs: null,
  hasLeft: false,
  watched: null,
  swings: new Map(),
  closedAt: new Map(),
  hits: [],
  startNodeID: null,
  engagedNodeID: null,
  signOut: null,
}));

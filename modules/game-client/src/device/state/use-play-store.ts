import type { ShownStatus } from '@vers/device-contract';
import { create } from 'zustand';
import type { AskedRun, AvatarChoice, FrameItem, ShownHit, SignOutEnd } from '../types';
import type { Swings } from './update-swings';

interface PlayState {
  readonly activeAvatarID: string | null;

  // what the device last said about playing the active avatar
  readonly choice: AvatarChoice;

  // null until the device has said it
  readonly status: ShownStatus | null;

  // whether the player has read why play stopped
  readonly hasClosedStop: boolean;

  // whether play has ended on this device since the page opened, as after a takeover
  readonly hasLeft: boolean;

  // the last frame that the device sent for the active avatar
  readonly watched: FrameItem | null;

  // the last frame of the fight that ended most recently in front of the player
  readonly ended: FrameItem | null;

  // the swing that each fighter of that frame is in
  readonly swings: Swings;

  // the node of each fight that ended in front of the player, by the entry that closed it
  readonly closedAt: ReadonlyMap<string, string>;

  // the hits whose numbers float over that frame
  readonly hits: ReadonlyArray<ShownHit>;

  // the fight that the player asked for and that hasn't begun, which no step back does
  readonly askedRun: AskedRun | null;

  // the node whose fight the player has already been taken to
  readonly engagedNodeID: string | null;

  // what the list of avatars says when it opens next
  readonly rosterNews: string | null;

  // null unless the player is signing out
  readonly signOut: SignOutEnd | null;
}

export const usePlayStore = create<PlayState>()(() => ({
  activeAvatarID: null,
  choice: 'waiting',
  status: null,
  hasClosedStop: false,
  hasLeft: false,
  watched: null,
  ended: null,
  swings: new Map(),
  closedAt: new Map(),
  hits: [],
  askedRun: null,
  engagedNodeID: null,
  rosterNews: null,
  signOut: null,
}));

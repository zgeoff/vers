import type { ChoiceTap } from '../gear/types';
import type { LeaveTap, StartTap } from '../types';

export type PlayTap = StartTap | LeaveTap | ChoiceTap;

// a tap with the save that the player saw when they made it
export type BoundTap = PlayTap & {
  readonly generation: number | undefined;
  readonly entryID: string | undefined;
  readonly historyID: string | undefined;
  readonly signInNumber: number | undefined;
};

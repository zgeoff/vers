import type { BoundTap } from './types';

// a choice counts from the next start, whichever fight is open by now, and a run ends only at a break
export function isForFight(tap: BoundTap, openEntryID: string | undefined) {
  return 'kind' in tap || tap.entryID === openEntryID;
}

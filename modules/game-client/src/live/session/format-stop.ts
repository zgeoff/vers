import type { ShownStatus } from '@vers/device-contract';
import { formatRefusal } from '../run/format-refusal';

export type StopReason = Extract<ShownStatus['doing'], { kind: 'stopped' }>['reason'];

// why play has stopped on this device, and what the player can do about it
export function formatStop(
  reason: StopReason,
  status: Pick<ShownStatus, 'isOffline' | 'mustSignIn' | 'mustUpdate'>,
): string {
  if (reason === 'cannot-save') {
    return 'This device could not save, so play has stopped. Free up storage on this device, then open the game again.';
  }

  if (reason === 'step-differs') {
    return 'This fight can’t go on because of a fault in the game. Start another one from the map.';
  }

  if (reason === 'no-time-left' && status.mustSignIn) {
    return 'Progress is paused — sign in to continue.';
  }

  if (reason === 'no-time-left' && status.mustUpdate) {
    return 'Progress is paused — update to continue.';
  }

  if (reason === 'no-time-left' && !status.isOffline) {
    return 'Progress is paused until the game has taken the fights that wait to be sent.';
  }

  return formatRefusal(reason) ?? 'Play has stopped. Start a fight from the map to go on.';
}

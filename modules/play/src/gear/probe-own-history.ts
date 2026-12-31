import type { Tx } from '@vers/sqlite';
import { readAvatar } from '../create-avatar';
import { readWriter } from '../open-avatar';
import type { GearInput, Player } from '../types';

// whether the call comes from the device that plays the avatar, in the history it plays now
export function probeOwnHistory(tx: Tx, player: Player, input: GearInput) {
  const avatar = readAvatar(tx, player, input.avatarID);

  return (
    avatar.history_id === input.historyID && readWriter(tx, player)?.device_id === input.deviceID
  );
}

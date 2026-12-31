import type { Tx } from '@vers/sqlite';
import { readAvatar } from './create-avatar';
import { play } from './storage/play';
import type { Player, PlayerCalls } from './types';

type Input = Parameters<PlayerCalls['renameAvatar']>[1];

type Answer = Awaited<ReturnType<PlayerCalls['renameAvatar']>>;

export function renameAvatar(tx: Tx, player: Player, input: Input): Answer {
  const avatarID = readAvatar(tx, player, input.avatarID).id;

  const others = tx.all(
    play
      .selectFrom('play_avatars')
      .select('id')
      .where((column) => column.fn<string>('lower', ['name']), '=', input.name.toLowerCase())
      .where('deleted_at_ms', 'is', null)
      .where('id', '!=', avatarID),
  );

  if (others.length > 0) {
    return { kind: 'name-taken' };
  }

  tx.all(play.updateTable('play_avatars').set({ name: input.name }).where('id', '=', avatarID));

  return { kind: 'renamed' };
}

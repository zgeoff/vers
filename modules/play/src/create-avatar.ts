import type { Clock } from '@vers/caller';
import type { LedgerTransaction } from '@vers/ledger';
import type { Tx } from '@vers/sqlite';
import { play } from './storage/play';
import type { CreateAvatarInput, GameParts, ListedAvatar, Player, PlayerCalls } from './types';

export function createID(random: GameParts['random']) {
  return Array.from(random(16), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function readAvatar(tx: Tx, player: Player, id: string) {
  const avatar = readDeliveryAvatar(tx, player, id);

  if (avatar.deleted_at_ms !== null) {
    throw new Error('NOT_FOUND');
  }

  return avatar;
}

export function readDeliveryAvatar(tx: Tx, player: Player, id: string) {
  const [row] = tx.all(
    play
      .selectFrom('play_avatars')
      .where('account_id', '=', player.accountID)
      .where('id', '=', id)
      .selectAll(),
  );

  if (!row) {
    throw new Error('NOT_FOUND');
  }

  return row;
}

const fields = [
  'id as avatarID',
  'name',
  'way',
  'xp',
  'level',
  'created_at_ms as createdAtMs',
] as const;

export function listAvatars(tx: Tx, player: Player): ReadonlyArray<ListedAvatar> {
  return tx.all(selectAvatars(player).select(fields).orderBy('created_at_ms').orderBy('id'));
}

export function createAvatar(
  tx: Tx,
  player: Player,
  input: CreateAvatarInput,
  source: Clock & Pick<GameParts, 'random'> & Pick<LedgerTransaction, 'addAvatar'>,
): Awaited<ReturnType<PlayerCalls['createAvatar']>> {
  const name = input.name;
  const way = input.way;
  const requestID = input.requestID;
  const [prior] = tx.all(selectAvatars(player).select(fields).where('request_id', '=', requestID));

  if (prior) {
    return { kind: 'created', avatar: prior };
  }

  if (!requestID || !/^[A-Za-z]{3,16}$/u.test(name) || (way !== 'trade' && way !== 'self-found')) {
    throw new TypeError('Invalid avatar');
  }

  if (tx.all(selectAvatars(player).where('way', '=', way).select('id')).length >= 5) {
    return { kind: 'too-many', most: 5 };
  }

  const id = createID(source.random);
  const seed = source.random(4);
  const mapSeed = new DataView(seed.buffer, seed.byteOffset, 4).getUint32(0) >>> 1;

  const [avatar] = tx.all(
    play
      .insertInto('play_avatars')
      .values({
        id,
        name,
        way,
        account_id: player.accountID,
        request_id: requestID,
        map_seed: mapSeed,
        created_at_ms: source.now(),
        deleted_at_ms: null,
        xp: 0,
        level: 1,
        history_id: null,
        tip_id: null,
        tip_entry_id: null,
        open_entry_id: null,
        link_count: 0,
        settled_entry_id: null,
        settled_core_json: null,
        plan_json: null,
        last_link_at_ms: null,
        held_at_ms: null,
        hold_ended_at_ms: null,
        hold_json: null,
      })
      .onConflict((conflict) => conflict.doNothing())
      .returning(fields),
  );

  if (!avatar) {
    if (tx.all(play.selectFrom('play_avatars').select('id').where('id', '=', id)).length > 0) {
      throw new Error('Duplicate avatar ID');
    }

    return { kind: 'name-taken' };
  }

  const economy = way === 'trade' ? 'trade' : `own:${id}`;

  source.addAvatar(id, economy);

  return { kind: 'created', avatar };
}

function selectAvatars(player: Player) {
  return play
    .selectFrom('play_avatars')
    .where('account_id', '=', player.accountID)
    .where('deleted_at_ms', 'is', null);
}

import type { Clock } from '@vers/caller';
import type { Tx } from '@vers/sqlite';
import { returnUnworn } from '../gear/return-unworn';
import { readWriter } from '../open-avatar';
import { play } from '../storage/play';
import type { Player, PlayerCalls } from '../types';
import { readCut } from './read-cut';
import { trimHistory } from './trim-history';

type Input = Parameters<PlayerCalls['leaveDevice']>[1];

type Answer = Awaited<ReturnType<PlayerCalls['leaveDevice']>>;

type Ports = Clock & { readonly observed: number };

export function leaveDevice(tx: Tx, player: Player, input: Input, ports: Ports): Answer {
  const writer = readWriter(tx, player);
  const signInNumber = writer?.sign_in_number ?? 0;

  if (signInNumber !== ports.observed) {
    throw new Error('UNAUTHORIZED');
  }

  if (!writer || signInNumber < input.signInNumber) {
    return { kind: 'links-missing' };
  }

  const deviceID = writer.device_id;

  if (deviceID === input.deviceID) {
    return signInNumber === input.signInNumber
      ? endHistories(tx, player, input, ports.now())
      : { kind: 'later-sign-in-won' };
  }

  const hasLeft = deviceID === null && signInNumber === input.signInNumber;

  return { kind: hasLeft ? 'left' : 'not-your-device', kept: readKept(tx, player, input.keep) };
}

function endHistories(tx: Tx, player: Player, input: Input, nowMs: number): Answer {
  const avatars = tx.all(
    play
      .selectFrom('play_avatars')
      .select(['id', 'history_id', 'deleted_at_ms'])
      .where('account_id', '=', player.accountID),
  );

  const trims = [];

  for (const named of input.keep) {
    const avatar = avatars.find((row) => row.id === named.avatarID);

    // a history of a deleted avatar has nothing left to end
    if (avatar && avatar.deleted_at_ms !== null) {
      continue;
    }

    const cut = avatar?.history_id === named.historyID ? readCut(tx, named) : null;

    if (cut === null) {
      return { kind: 'links-missing' };
    }

    trims.push({ avatarID: named.avatarID, historyID: named.historyID, cut });
  }

  for (const trim of trims) {
    trimHistory(tx, player, trim, nowMs);
  }

  for (const avatar of avatars) {
    if (avatar.history_id === null || avatar.deleted_at_ms !== null) {
      continue;
    }

    tx.all(
      play
        .updateTable('play_histories')
        .set({ end_reason: 'signed-out', ended_at_ms: nowMs })
        .where('id', '=', avatar.history_id),
    );

    tx.all(play.updateTable('play_avatars').set({ history_id: null }).where('id', '=', avatar.id));

    // the device forgets its rights as it leaves, so it can't give them back later
    returnUnworn(tx, avatar.id, nowMs);
  }

  tx.all(
    play
      .updateTable('play_writers')
      .set({ device_id: null })
      .where('account_id', '=', player.accountID),
  );

  return { kind: 'left', kept: readKept(tx, player, input.keep) };
}

function readKept(tx: Tx, player: Player, keep: Input['keep']) {
  return keep.map((named) => {
    const [last] = tx.all(
      play
        .selectFrom('play_entries as e')
        .innerJoin('play_avatars as a', 'a.id', 'e.avatar_id')
        .select('e.id')
        .where('a.account_id', '=', player.accountID)
        .where('e.avatar_id', '=', named.avatarID)
        .where('e.history_id', '=', named.historyID)
        .where('e.void_at_ms', 'is', null)
        .orderBy('e.position', 'desc')
        .limit(1),
    );

    return { avatarID: named.avatarID, lastEntryID: last?.id ?? null };
  });
}

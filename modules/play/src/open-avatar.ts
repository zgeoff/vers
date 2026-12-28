import type { Json } from '@vers/canonical-json';
import type { Tx } from '@vers/sqlite';
import { createID, readAvatar } from './create-avatar';
import { play } from './storage/play';
import type { GameParts, News, Plan, Player, PlayerCalls, RulesVersion } from './types';

export function readWriter(tx: Tx, player: Player) {
  return tx.all(
    play.selectFrom('play_writers').selectAll().where('account_id', '=', player.accountID),
  )[0];
}

export function createSignInNumber(tx: Tx, player: Player, observed: number) {
  const writer = readWriter(tx, player);

  if ((writer?.sign_in_number ?? 0) !== observed) {
    throw new Error('UNAUTHORIZED');
  }

  const signInNumber = (writer?.issued_number ?? 0) + 1;

  tx.all(
    play
      .insertInto('play_writers')
      .values({
        account_id: player.accountID,
        device_id: null,
        issued_number: signInNumber,
        sign_in_number: 0,
        time_left_ms: null,
        time_left_at_ms: 0,
        time_rate: 1,
        restored_to_ms: null,
        unpaid_bytes: 0,
      })
      .onConflict((conflict) =>
        conflict.column('account_id').doUpdateSet({ issued_number: signInNumber }),
      ),
  );

  return { signInNumber };
}

export function takeDevice(
  tx: Tx,
  player: Player,
  input: Parameters<PlayerCalls['takeDevice']>[1],
  observed: number,
): Awaited<ReturnType<PlayerCalls['takeDevice']>> {
  const writer = readWriter(tx, player);
  const deviceID = input.deviceID;
  const signInNumber = input.signInNumber;
  const histories = input.histories;

  if (
    !writer ||
    !deviceID ||
    !Number.isSafeInteger(signInNumber) ||
    signInNumber < 1 ||
    signInNumber > writer.issued_number ||
    histories.length > 0
  ) {
    throw new TypeError('Expected first sign-in');
  }

  const repeat = writer.device_id === deviceID && writer.sign_in_number === signInNumber;

  if (!repeat) {
    if (writer.sign_in_number !== observed) {
      throw new Error('UNAUTHORIZED');
    }

    if (writer.device_id !== null) {
      return { kind: 'later-sign-in-won' };
    }

    tx.all(
      play
        .updateTable('play_writers')
        .set({ device_id: deviceID, sign_in_number: signInNumber })
        .where('account_id', '=', player.accountID),
    );
  }

  return { kind: 'taken', timeLeftMs: null, restoredToMs: writer.restored_to_ms };
}

export function readNews(
  avatar: ReturnType<typeof readAvatar>,
  read: (avatarID: string) => Pick<News, 'marks' | 'versions' | 'askAgainMs'>,
): News {
  return {
    ...read(avatar.id),
    ...(avatar.tip_entry_id !== avatar.settled_entry_id && avatar.held_at_ms === null
      ? { askAgainMs: 1000 }
      : {}),
    timeLeftMs: null,
    settledID: avatar.settled_entry_id,
    isHeld: avatar.held_at_ms !== null,
  };
}

export function readPlan(raw: string | null): Plan | null {
  if (raw === null) {
    return null;
  }

  const value: unknown = JSON.parse(raw);

  if (
    typeof value === 'object' &&
    value &&
    'number' in value &&
    typeof value.number === 'number' &&
    Number.isSafeInteger(value.number) &&
    'afterDefeat' in value &&
    (value.afterDefeat === 'retry' || value.afterDefeat === 'stop') &&
    'repeats' in value
  ) {
    const run = value.repeats;
    const base = { number: value.number, afterDefeat: value.afterDefeat } as const;

    if (run === null) {
      return { ...base, repeats: null };
    }

    if (
      typeof run === 'object' &&
      'kind' in run &&
      run.kind === 'start' &&
      'nodeID' in run &&
      typeof run.nodeID === 'string' &&
      'activityID' in run &&
      typeof run.activityID === 'string'
    ) {
      return {
        ...base,
        repeats: { kind: 'start', nodeID: run.nodeID, activityID: run.activityID },
      };
    }
  }

  throw new Error('Invalid stored plan');
}

export function openAvatar(
  tx: Tx,
  player: Player,
  input: Parameters<PlayerCalls['openAvatar']>[1],
  ports: Pick<GameParts, 'random'> & {
    now: () => number;
    readNews: Parameters<typeof readNews>[1];
    readVersion: (version: number) => RulesVersion;
  },
): Awaited<ReturnType<PlayerCalls['openAvatar']>> {
  const avatarID = input.avatarID;
  const deviceID = input.deviceID;
  const unsentIDs = input.unsentIDs;
  const avatar = readAvatar(tx, player, avatarID);

  const entries = play
    .selectFrom('play_entries')
    .where('avatar_id', '=', avatarID)
    .where('void_at_ms', 'is', null);

  const storedIDs =
    unsentIDs.length > 0
      ? tx
          .all(entries.select('id').where('id', 'in', unsentIDs).orderBy('position'))
          .map((row) => row.id)
      : [];

  if (readWriter(tx, player)?.device_id !== deviceID) {
    return { kind: 'not-your-device', storedIDs };
  }

  const now = ports.now();
  const historyID = avatar.history_id ?? createID(ports.random);

  if (avatar.history_id === null) {
    tx.all(
      play.insertInto('play_histories').values({
        id: historyID,
        avatar_id: avatarID,
        started_at_ms: now,
        end_reason: null,
        ended_at_ms: null,
      }),
    );

    tx.all(
      play.updateTable('play_avatars').set({ history_id: historyID }).where('id', '=', avatarID),
    );
  }

  const tip =
    avatar.tip_entry_id === null
      ? null
      : tx.all(entries.select('stated_json').where('id', '=', avatar.tip_entry_id))[0];

  const stated: unknown = JSON.parse(tip?.stated_json ?? 'null');
  let core: unknown;

  if (stated === null) {
    core = JSON.parse(avatar.settled_core_json ?? 'null');
  } else if (typeof stated === 'object' && 'core' in stated) {
    core = stated.core;
  }

  if (!isJson(core)) {
    throw new Error('Missing avatar core');
  }

  let openStage = null;
  const entryID = avatar.open_entry_id;

  if (entryID !== null) {
    const [row] = tx.all(entries.select('version').where('id', '=', entryID));

    if (!row) {
      throw new Error('Missing open entry');
    }

    let previousID = entryID;

    const steps = tx
      .all(
        play
          .selectFrom('play_steps')
          .selectAll()
          .where('history_id', '=', historyID)
          .where('open_entry_id', '=', entryID)
          .orderBy('position'),
      )
      .map((step) => {
        const value = {
          id: step.id,
          openEntryID: entryID,
          previousID,
          atMs: step.at_ms,
          result: step.result,
        };

        previousID = step.id;

        return value;
      });

    openStage = { entryID, steps, version: ports.readVersion(row.version) };
  }

  return {
    kind: 'opened',
    name: avatar.name,
    way: avatar.way,
    mapSeed: avatar.map_seed,
    historyID,
    historyAfterID: null,
    lastStoredID: avatar.tip_id,
    tipEntryID: avatar.tip_entry_id,
    core,
    openStage,
    storedIDs,
    plan: readPlan(avatar.plan_json),
    sinceLastLinkMs:
      avatar.last_link_at_ms === null ? null : Math.max(0, now - avatar.last_link_at_ms),
    news: readNews(avatar, ports.readNews),
  };
}

export function isJson(value: unknown): value is Json {
  return (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'boolean' ||
    Number.isSafeInteger(value) ||
    (typeof value === 'object' && Object.values(value).every((child: unknown) => isJson(child)))
  );
}

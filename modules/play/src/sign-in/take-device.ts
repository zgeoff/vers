import type { Clock } from '@vers/caller';
import type { Tx } from '@vers/sqlite';
import { createID } from '../create-avatar';
import { measureTimeLeft } from '../delivery/measure-time-left';
import { readWriter } from '../open-avatar';
import { play } from '../storage/play';
import type { GameParts, Player, PlayerCalls } from '../types';
import { createHistory } from './create-history';

type Input = Parameters<PlayerCalls['takeDevice']>[1];

type Ports = Clock &
  Pick<GameParts, 'dayLimitMs' | 'random'> & {
    readonly observed: number;
    readonly isQA?: boolean;
  };

const QA_TIME_RATE = 20;

export function takeDevice(
  tx: Tx,
  player: Player,
  input: Input,
  ports: Ports,
): Awaited<ReturnType<PlayerCalls['takeDevice']>> {
  const writer = readWriter(tx, player);
  const deviceID = input.deviceID;
  const signInNumber = input.signInNumber;

  if (
    !writer ||
    !deviceID ||
    !Number.isSafeInteger(signInNumber) ||
    signInNumber < 1 ||
    signInNumber > writer.issued_number
  ) {
    throw new Error('BAD_REQUEST');
  }

  const repeat = writer.device_id === deviceID && writer.sign_in_number === signInNumber;
  const nowMs = ports.now();
  const timeLeftMs = measureTimeLeft(writer, ports.dayLimitMs, nowMs);

  if (!repeat) {
    if (writer.sign_in_number !== ports.observed) {
      throw new Error('UNAUTHORIZED');
    }

    if (signInNumber <= writer.sign_in_number) {
      return { kind: 'later-sign-in-won' };
    }

    replaceHistories(tx, player, input.histories, ports);

    tx.all(
      play
        .updateTable('play_writers')
        .set({
          device_id: deviceID,
          sign_in_number: signInNumber,

          // the time up to now filled at the old rate
          time_left_ms: timeLeftMs ?? writer.time_left_ms,
          time_left_at_ms: Math.max(nowMs, writer.time_left_at_ms),
          time_rate: ports.isQA === true ? QA_TIME_RATE : 1,
          restore_answered: writer.restored_to_ms === null ? 0 : 1,
        })
        .where('account_id', '=', player.accountID),
    );
  }

  return {
    kind: 'taken',
    timeLeftMs,
    restoredToMs: writer.restored_to_ms,
  };
}

function replaceHistories(tx: Tx, player: Player, saved: Input['histories'], ports: Ports) {
  const now = ports.now();

  const avatars = tx.all(
    play
      .selectFrom('play_avatars')
      .select(['id', 'history_id', 'tip_id'])
      .where('account_id', '=', player.accountID)
      .where('deleted_at_ms', 'is', null),
  );

  for (const avatar of avatars) {
    const named = saved.find((history) => history.avatarID === avatar.id);

    if (named && named.historyID === avatar.history_id) {
      continue;
    }

    // a restored game never stored this history, and the avatar is still where it began
    const goesOn =
      named !== undefined &&
      named.afterID === avatar.tip_id &&
      tx.all(play.selectFrom('play_histories').select('id').where('id', '=', named.historyID))
        .length === 0;

    if (avatar.history_id !== null) {
      tx.all(
        play
          .updateTable('play_histories')
          .set({ end_reason: 'taken-over', ended_at_ms: now })
          .where('id', '=', avatar.history_id),
      );
    } else if (!goesOn) {
      continue;
    }

    const historyID = goesOn ? named.historyID : createID(ports.random);

    createHistory(tx, avatar.id, historyID, now);
  }
}

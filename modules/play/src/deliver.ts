import { stringifyCanonical } from '@vers/canonical-json';
import { buildStep, hashFact, isEntryIntact } from '@vers/chain';
import type { Entry } from '@vers/chain';
import type { Tx } from '@vers/sqlite';
import { match } from 'ts-pattern';
import { readDeliveryAvatar } from './create-avatar';
import { measureTimeLeft } from './delivery/measure-time-left';
import { readEndedHistory } from './delivery/read-ended-history';
import { readNode } from './delivery/reveal-nodes';
import { resolveLiveRight } from './gear/resolve-live-right';
import type { Preparation, RightReader } from './gear/types';
import { writeRights } from './gear/write-rights';
import { readNews, readPlan, readWriter } from './open-avatar';
import { play } from './storage/play';
import type { ChainLink, DeliverInput, DeliverReply, Player } from './types';

// Four hashes are exactly 64 ASCII bytes. Only the decimal timestamp varies.
const hash = '0'.repeat(64);

const stepBytes = stringifyCanonical({
  id: hash,
  openEntryID: hash,
  previousID: hash,
  result: hash,
  atMs: 7_200_000,
}).length;

// A full stage must still have room for either a close or a replacement.
// Keep both slots until settlement so another avatar cannot spend the difference.
const stageBytes = 2 * 32_768 + 1000 * stepBytes;

interface Admission {
  readonly ledger: RightReader;
  readonly needKey?: (id: string) => void;
  readonly nodeKeys?: ReadonlyMap<string, Uint8Array>;
  readonly dayLimitMs: number | null;
  now: () => number;
  readNews: Parameters<typeof readNews>[2];
  admit: (
    entry: Entry,
    avatar: ReturnType<typeof readDeliveryAvatar>,
  ) => Extract<DeliverReply['outcome'], { kind: 'wait' | 'never' }> | null;
}

export function deliver(
  tx: Tx,
  player: Player,
  input: DeliverInput,
  ports: Admission,
): DeliverReply {
  const avatarID = input.avatarID;
  const deviceID = input.deviceID;
  const historyID = input.historyID;
  const links = input.links;
  const afterID = input.afterID;
  const avatar = readDeliveryAvatar(tx, player, avatarID);
  const writer = readWriter(tx, player);
  const nowMs = ports.now();
  let plan = readPlan(avatar.plan_json);
  let timeLeftMs = measureTimeLeft(writer, ports.dayLimitMs, nowMs);

  const reply = (outcome: DeliverReply['outcome'], lastStoredID = avatar.tip_id): DeliverReply => ({
    outcome,
    lastStoredID,
    planNumber: plan?.number ?? 0,
    news: readNews(avatar, timeLeftMs, ports.readNews),
  });

  const isDeleted = avatar.deleted_at_ms !== null;

  if (isDeleted || avatar.history_id !== historyID || writer?.device_id !== deviceID) {
    const ended = readEndedHistory(tx, input);

    if (!isDeleted && (!writer || !ended)) {
      return reply({ kind: 'history-unknown' });
    }

    const reason = isDeleted ? 'avatar-deleted' : (ended?.reason ?? 'taken-over');

    return reply({ kind: 'history-ended', historyID, reason }, ended?.lastStoredID ?? null);
  }

  if (writer.restore_answered === 1) {
    tx.all(
      play
        .updateTable('play_writers')
        .set({ restored_to_ms: null, restore_answered: 0 })
        .where('account_id', '=', player.accountID),
    );
  }

  if (input.plan && input.plan.number > (plan?.number ?? 0)) {
    plan = input.plan;

    const planJson = stringifyCanonical({ ...plan, repeats: plan.repeats && { ...plan.repeats } });

    readPlan(planJson);

    tx.all(
      play.updateTable('play_avatars').set({ plan_json: planJson }).where('id', '=', avatarID),
    );
  }

  const isStored = (id: string | null) =>
    id === null ||
    id === avatar.tip_id ||
    tx.all(
      play
        .selectFrom('play_entries')
        .select('id')
        .where('history_id', '=', historyID)
        .where('id', '=', id)
        .where('void_at_ms', 'is', null),
    ).length > 0 ||
    tx.all(
      play
        .selectFrom('play_steps')
        .select('id')
        .where('history_id', '=', historyID)
        .where('id', '=', id),
    ).length > 0;

  const last = links.at(-1);
  const lastID = last ? readID(last) : afterID;

  if (isStored(lastID)) {
    return reply({ kind: 'landed' });
  }

  const overlap = links.findIndex((link) => readID(link) === avatar.tip_id);

  if (afterID !== avatar.tip_id && overlap === -1) {
    return reply({ kind: 'resend' });
  }

  const now = Math.max(nowMs, avatar.last_link_at_ms ?? 0);
  let reserved = 0;
  const capacity = { current: 0 };

  for (const row of tx.all(
    play
      .selectFrom('play_avatars as a')
      .innerJoin('play_entries as e', 'e.id', 'a.open_entry_id')
      .select([
        'a.id',
        'a.settled_entry_id',
        'a.settled_open_entry_id',
        'e.id as opening',
        'e.bytes',
        'e.position',
      ])
      .where('a.account_id', '=', player.accountID)
      .where('a.deleted_at_ms', 'is', null),
  )) {
    const remaining = stageBytes - readStepBytes(tx, row.opening);

    if (row.id === avatarID) {
      capacity.current = remaining;
    } else {
      // A replacement can consume the previous reservation. Settlement frees
      // its own entry and the preceding stage's steps in the same transaction.
      let credit = 0;

      if (row.settled_open_entry_id !== null && row.opening !== row.settled_open_entry_id) {
        const [prior] = tx.all(
          play
            .selectFrom('play_entries')
            .select('id')
            .where('avatar_id', '=', row.id)
            .where('position', '<', row.position)
            .orderBy('position', 'desc')
            .limit(1),
        );

        if (prior?.id === row.settled_entry_id) {
          credit = row.bytes + readStepBytes(tx, row.settled_open_entry_id);
        }
      }

      reserved += Math.max(0, remaining - credit);
    }
  }

  let opening = readOpening(tx, avatar.open_entry_id);

  for (const link of links.slice(overlap + 1)) {
    const id = readID(link);
    const malformed = () => reply({ kind: 'never', fromID: id, reason: 'malformed' });
    const position = avatar.link_count + 1;
    let encoded: string;

    const checkSize = (value: string) => {
      const bytes = new TextEncoder().encode(value).length;

      if (bytes > 32_768) {
        return malformed();
      }

      const replacing =
        link.kind === 'entry' &&
        link.entry.role === 'opens' &&
        avatar.open_entry_id !== null &&
        avatar.tip_entry_id === avatar.settled_entry_id;

      const next =
        link.kind === 'step'
          ? capacity.current - bytes
          : match(link.entry.role)
              .with('opens', () => stageBytes)
              .with('closes', () => 0)
              .with('other', () => capacity.current)
              .exhaustive();

      const required = replacing ? capacity.current - bytes : next;

      if (writer.unpaid_bytes + bytes + reserved + Math.max(0, required) > 67_108_864) {
        return reply({ kind: 'wait', reason: 'too-much-unpaid', retryAfterMs: 1000 });
      }

      capacity.current = next;

      return null;
    };

    if (link.kind === 'entry') {
      const entry = link.entry;

      if (
        !isEntryIntact(entry) ||
        entry.avatarID !== avatarID ||
        entry.historyID !== historyID ||
        entry.previousID !== (avatar.tip_entry_id ?? historyID) ||
        (entry.role === 'closes' && avatar.open_entry_id === null)
      ) {
        return malformed();
      }

      const { stated, ...fields } = entry;

      encoded = stringifyCanonical({ ...fields, stated: { ...stated } });

      const size = checkSize(encoded);

      if (size) {
        return size;
      }

      const refusal = ports.admit(entry, avatar);

      if (refusal) {
        return reply(refusal);
      }

      const facts = checkFacts(tx, { avatar, input, entry }, ports);

      if (facts.issue) {
        return reply(facts.issue);
      }

      const missingMs = timeLeftMs === null ? 0 : entry.playedMs - timeLeftMs;

      if (missingMs > 0) {
        const untilFillsMs = Math.max(0, writer.time_left_at_ms - nowMs);
        const fillMs = Math.ceil(missingMs / writer.time_rate);
        const retryAfterMs = Math.max(1000, untilFillsMs + fillMs);

        return reply({ kind: 'wait', reason: 'not-enough-time', retryAfterMs });
      }

      // nothing after this refuses the entry, so a refused one never leaves an item in use
      if (!writeRights(tx, avatarID, facts.lost)) {
        return reply(pickMissing(avatar, id));
      }

      if (timeLeftMs !== null) {
        timeLeftMs -= entry.playedMs;
        writer.time_left_ms = timeLeftMs;
        writer.time_left_at_ms = Math.max(nowMs, writer.time_left_at_ms);
      }

      tx.all(
        play.insertInto('play_entries').values({
          id,
          avatar_id: avatarID,
          history_id: historyID,
          position,
          bytes: new TextEncoder().encode(encoded).length,
          session_id: player.sessionID,
          entry_json: stringifyCanonical(fields),
          stated_json: stringifyCanonical({ ...stated }),
          role: entry.role,
          version: entry.version,
          settled_at_ms: null,
          paid_xp: null,
          landed_at_ms: now,
          void_at_ms: null,
        }),
      );

      avatar.tip_entry_id = id;

      if (entry.role !== 'other') {
        avatar.open_entry_id = entry.role === 'opens' ? id : null;
        opening = { stepCount: 0, lastID: avatar.open_entry_id, lastAtMs: 0 };
      }
    } else {
      const step = link.step;

      // a choice can come between two steps, and never breaks the links between them
      if (step.openEntryID !== avatar.open_entry_id || step.previousID !== opening.lastID) {
        return malformed();
      }

      try {
        if (buildStep(step).id !== id) {
          return malformed();
        }
      } catch {
        return malformed();
      }

      if (step.atMs > 7_200_000) {
        return reply({ kind: 'never', reason: 'stage-too-long', fromID: id });
      }

      if (step.atMs < opening.lastAtMs) {
        return malformed();
      }

      encoded = stringifyCanonical({ ...step });

      const size = checkSize(encoded);

      if (size) {
        return size;
      }

      if (opening.stepCount >= 1000) {
        return reply({ kind: 'never', reason: 'stage-too-long', fromID: id });
      }

      tx.all(
        play.insertInto('play_steps').values({
          history_id: historyID,
          id,
          open_entry_id: step.openEntryID,
          position,
          bytes: new TextEncoder().encode(encoded).length,
          at_ms: step.atMs,
          result: step.result,
        }),
      );

      opening = { stepCount: opening.stepCount + 1, lastID: id, lastAtMs: step.atMs };
    }

    writer.unpaid_bytes += new TextEncoder().encode(encoded).length;

    avatar.tip_id = id;
    avatar.link_count = position;

    // a choice takes no time, so the fight or the wait that it falls in goes on from the last play
    if (link.kind === 'step' || link.entry.role !== 'other') {
      avatar.last_link_at_ms = now;
    }

    tx.all(
      play
        .updateTable('play_avatars')
        .set({
          tip_id: id,
          tip_entry_id: avatar.tip_entry_id,
          open_entry_id: avatar.open_entry_id,
          link_count: position,
          last_link_at_ms: avatar.last_link_at_ms,
        })
        .where('id', '=', avatarID),
    );

    tx.all(
      play
        .updateTable('play_writers')
        .set({
          unpaid_bytes: writer.unpaid_bytes,
          time_left_ms: writer.time_left_ms,
          time_left_at_ms: writer.time_left_at_ms,
        })
        .where('account_id', '=', player.accountID),
    );
  }

  return reply({ kind: 'landed' });
}

function readID(link: ChainLink) {
  return link.kind === 'entry' ? link.entry.id : link.step.id;
}

function readStepBytes(tx: Tx, entryID: string) {
  return tx
    .all(play.selectFrom('play_steps').select('bytes').where('open_entry_id', '=', entryID))
    .reduce((sum, row) => sum + row.bytes, 0);
}

function readOpening(tx: Tx, entryID: string | null) {
  const steps =
    entryID === null
      ? []
      : tx.all(
          play
            .selectFrom('play_steps')
            .select(['id', 'at_ms'])
            .where('open_entry_id', '=', entryID)
            .orderBy('position'),
        );

  const last = steps.at(-1);

  return { stepCount: steps.length, lastID: last?.id ?? entryID, lastAtMs: last?.at_ms ?? 0 };
}

interface Arrival {
  readonly avatar: ReturnType<typeof readDeliveryAvatar>;
  readonly input: DeliverInput;
  readonly entry: Entry;
}

interface CheckedFacts {
  readonly issue: DeliverReply['outcome'] | null;

  // the rights that the entry names and a restore lost
  readonly lost: ReadonlyArray<Preparation>;
}

function checkFacts(tx: Tx, arrival: Arrival, ports: Admission): CheckedFacts {
  const avatar = arrival.avatar;
  const input = arrival.input;
  const entry = arrival.entry;
  const id = entry.id;

  if (entry.playedMs > 7_200_000) {
    return { issue: { kind: 'never', fromID: id, reason: 'stage-too-long' }, lost: [] };
  }

  const keys = ports.nodeKeys ?? new Map<string, Uint8Array>();
  const lost: Array<Preparation> = [];

  for (const fact of entry.facts) {
    if (fact.id.startsWith('wear:')) {
      const named = { itemID: fact.id.slice('wear:'.length), hash: fact.hash };
      const right = resolveLiveRight(tx, input, named, ports.ledger);

      if (right.kind === 'gone') {
        return { issue: pickMissing(avatar, id), lost: [] };
      }

      if (right.kind === 'lost') {
        lost.push(right.preparation);
      }

      continue;
    }

    const node = fact.id.startsWith('revealed-node:')
      ? readNode(tx, avatar, fact.id.slice('revealed-node:'.length), keys)
      : null;

    if (!node || hashFact({ ...node }) !== fact.hash) {
      if (node === undefined) {
        ports.needKey?.(fact.id.slice('revealed-node:'.length));
      }

      return { issue: pickMissing(avatar, id, node === undefined), lost: [] };
    }
  }

  return { issue: null, lost };
}

// a fact that isn't here can still come, from a node key or from the proof of earlier play
function pickMissing(
  avatar: Arrival['avatar'],
  id: string,
  isKeyLate = false,
): DeliverReply['outcome'] {
  return isKeyLate || avatar.tip_entry_id !== avatar.settled_entry_id
    ? { kind: 'wait', reason: 'server-catching-up', retryAfterMs: 1000 }
    : { kind: 'never', reason: 'fact-lost', fromID: id };
}

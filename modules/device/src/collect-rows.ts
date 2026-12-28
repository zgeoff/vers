import type { Json } from '@vers/canonical-json';
import type { ChainLink } from '@vers/play/contract';
import type { RevealedNode } from '@vers/rules';
import { resolvePrefix, resolveSave } from './resolve-save';
import type {
  Answer,
  LinksWrite,
  PlayNotice,
  PlayPoint,
  Row,
  SavedClose,
  SavedSummary,
  SignInWrite,
  State,
} from './types';

export function collectRows(state: State, accountID: string) {
  return [...state.rows.values()].filter((row) => row.avatar.identity.accountID === accountID);
}

export function matches(row: Row, from: PlayPoint) {
  return (
    row.avatar.identity.avatarID === from.avatarID &&
    row.avatar.identity.historyID === from.historyID &&
    row.avatar.play.lastLinkID === from.lastLinkID
  );
}

function writeRecords(row: Row, puts: LinksWrite['puts']) {
  for (const put of puts) {
    const key = put.key;
    const value = put.value;

    if (
      key !== null &&
      typeof key === 'object' &&
      'kind' in key &&
      key['kind'] === 'node' &&
      'id' in key &&
      typeof key['id'] === 'string'
    ) {
      if (value === null) {
        row.records.delete(key['id']);
      } else {
        row.records.set(key['id'], value);
      }
    }
  }
}

export function writeNotices(state: State, notices: ReadonlyArray<PlayNotice>) {
  for (const notice of notices) {
    state.notices.set(notice.id, notice);
  }
}

export function keepClose(close: SavedClose) {
  return !close.seen || !(close.state === 'paid' || close.state === 'lost');
}

export function writeBase(state: State, base: SignInWrite['bases'][number]) {
  const identity = base.identity;
  const sent = base.sent;
  const old = state.rows.get(identity.avatarID);
  const same = old?.avatar.identity.historyID === identity.historyID;
  const plan = same ? old.avatar.play.plan : null;
  const incoming = base.play.plan;

  const play =
    plan && (!incoming || plan.number >= incoming.number) ? { ...base.play, plan } : base.play;

  const prefix = old?.positions.get(sent.lastStoredID);
  const closes: Array<SavedClose> = [];

  for (const close of old?.avatar.summary.closes ?? []) {
    let retained = close;

    if (prefix && close.historyID === old?.avatar.identity.historyID) {
      if (close.position > prefix.position) {
        retained = updateClose(close, { state: 'lost' });
      } else if (close.state === 'unsent') {
        retained = updateClose(close, { state: 'stored' });
      }
    }

    if (keepClose(retained)) {
      closes.push(retained);
    }
  }

  const summary: SavedSummary = {
    generation: ++state.sequence,
    absence: same ? (old?.avatar.summary.absence ?? null) : null,
    closes,
  };

  const position = same ? (prefix?.position ?? old?.tip ?? 0) : 0;

  const positions: Row['positions'] = new Map();

  if (same && prefix) {
    for (const [id, earlier] of old.positions) {
      if (earlier.position < prefix.position) {
        positions.set(id, { position: earlier.position, playedMs: 0 });
      }
    }
  }

  positions.set(sent.lastStoredID, { position, playedMs: 0 });

  const row: Row = {
    avatar: { identity, play, sent, summary },
    cutoffs: same ? old.cutoffs : [],
    links: [],
    positions,
    stored: position,
    tip: position,
    totalMs: 0,
    steps: [...base.steps],
    facts: same ? old.facts : new Map<string, RevealedNode>(),
    records: new Map(),
  };

  writeRecords(row, base.records);

  state.rows.set(identity.avatarID, row);

  writeNotices(state, base.notices);
}

export function writePrefix(state: State, row: Row, lastStoredID: string | null, reset: boolean) {
  const prefix = resolvePrefix(
    row.positions,
    lastStoredID,
    row.links[0]?.position ?? row.tip + 1,
    row.totalMs,
  );

  const avatar = row.avatar;
  const summary = avatar.summary;
  const stored = row.positions.get(lastStoredID)?.position;

  if (stored !== undefined) {
    row.stored = stored;
  }

  avatar.sent = {
    ...avatar.sent,
    lastStoredID,
    endedBy: prefix.kind === 'missing' ? 'missing-link' : avatar.sent.endedBy,
  };

  avatar.summary = {
    ...summary,
    generation: reset ? ++state.sequence : summary.generation,
    closes: summary.closes.map((close): SavedClose => {
      if (
        close.historyID !== avatar.identity.historyID ||
        close.state === 'lost' ||
        (!reset && close.state === 'paid')
      ) {
        return close;
      }

      if (stored !== undefined && close.position <= stored) {
        return updateClose(close, { state: 'stored' });
      }

      if (prefix.kind === 'missing') {
        return close;
      }

      return updateClose(close, { state: 'unsent' });
    }),
  };
}

function pickXP(core: Json) {
  return core !== null && typeof core === 'object' && 'xp' in core && typeof core['xp'] === 'number'
    ? core['xp']
    : 0;
}

function countKills(pay: Json) {
  let kills = 0;

  if (
    pay !== null &&
    typeof pay === 'object' &&
    'figures' in pay &&
    Array.isArray(pay['figures'])
  ) {
    const figures: ReadonlyArray<Json> = pay['figures'];

    for (const figure of figures) {
      if (
        figure !== null &&
        typeof figure === 'object' &&
        'name' in figure &&
        figure['name'] === 'fight/kills' &&
        'amount' in figure &&
        typeof figure['amount'] === 'number'
      ) {
        kills += figure['amount'];
      }
    }
  }

  return kills;
}

export function writeLinks(row: Row, write: LinksWrite, clockSeenMs: number): Answer {
  const avatar = row.avatar;
  const summary = avatar.summary;
  const closes = [...summary.closes];
  let core = avatar.play.core;
  let atMs = write.play.playedUntilMs;

  const times = new Map<string, number>();

  for (const link of write.links.toReversed()) {
    if (link.kind === 'entry') {
      times.set(link.entry.id, atMs);

      atMs -= link.entry.playedMs;
    }
  }

  const [first] = write.links;
  const fresh = first?.kind === 'entry' && first.entry.role === 'opens' && atMs === write.nowMs;

  const save = resolveSave(
    {
      prepared: atMs,
      current: fresh ? write.nowMs : avatar.play.playedUntilMs,
      nowMs: write.nowMs,
      clockSeenMs,
    },
    avatar.play.plan,
    write.play.plan,
  );

  if (save.kind === 'moved') {
    return 'moved';
  }

  let last = avatar.play.lastLinkID;

  for (const link of write.links) {
    const id = link.kind === 'entry' ? link.entry.id : link.step.id;

    if (row.positions.has(id)) {
      return 'moved';
    }

    row.tip++;
    last = id;

    if (link.kind === 'entry') {
      const entry = link.entry;

      if (
        entry.avatarID !== avatar.identity.avatarID ||
        entry.historyID !== avatar.identity.historyID
      ) {
        return 'moved';
      }

      row.totalMs += entry.playedMs;

      if (entry.role === 'opens' || entry.role === 'closes') {
        row.steps = [];
      }

      if (entry.role === 'closes') {
        const endMs = times.get(id) ?? Infinity;
        const absence = row.cutoffs.find((group) => endMs <= group.cutoffMs) ?? summary.absence;
        const away = absence !== null && (absence.cutoffMs === null || endMs <= absence.cutoffMs);

        closes.push({
          entryID: id,
          historyID: entry.historyID,
          position: row.tip,
          absenceID: away ? absence.id : null,
          seen: !away,
          state: 'unsent',
          xp: pickXP(entry.stated.core) - pickXP(core),
          kills: countKills(entry.stated.pay),
        });
      }

      core = entry.stated.core;
    } else {
      row.steps.push(link.step);
    }

    row.positions.set(id, { position: row.tip, playedMs: row.totalMs });
    row.links.push({ link, position: row.tip, atMs: write.nowMs });
  }

  if (last !== write.play.lastLinkID || write.links.length === 0) {
    return 'moved';
  }

  row.cutoffs = row.cutoffs.filter((group) => group.cutoffMs > write.play.playedUntilMs);
  avatar.play = { ...write.play, plan: save.plan };
  avatar.summary = { ...summary, closes };

  writeRecords(row, write.puts);

  return 'saved';
}

export function readAvatar(row: Row | undefined) {
  return structuredClone(row?.avatar);
}

export function collectUnsent(row: Row | undefined) {
  const links: Array<ChainLink> = [];

  if (row && row.avatar.sent.endedBy !== null) {
    return links;
  }

  let bytes = 2;

  for (const saved of row?.links ?? []) {
    if (!row || saved.position <= row.stored) {
      continue;
    }

    bytes +=
      new TextEncoder().encode(JSON.stringify(saved.link)).length + (links.length > 0 ? 1 : 0);

    if (bytes > 256 * 1024 || links.length === 500) {
      break;
    }

    links.push(saved.link);
  }

  return structuredClone(links);
}

export function countLost(rows: Array<Row>) {
  let fights = 0;
  let playedMs = 0;

  for (const row of rows) {
    for (const saved of row.links) {
      const link = saved.link;
      const position = saved.position;

      if (position <= row.stored || link.kind !== 'entry') {
        continue;
      }

      if (link.entry.role === 'closes') {
        fights++;
        playedMs += link.entry.playedMs;
      }

      if (link.entry.id === row.avatar.play.openStage?.entryID) {
        fights++;
        playedMs += row.steps.at(-1)?.atMs ?? 0;
      }
    }
  }

  return { fights, playedMs };
}

export function updateClose(
  close: SavedClose,
  change: Partial<Pick<SavedClose, 'state' | 'seen'>>,
): SavedClose {
  return { ...close, ...change };
}

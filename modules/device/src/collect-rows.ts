import type { ChainLink } from '@vers/play/contract';
import type { RevealedNode } from '@vers/rules';
import { resolvePrefix } from './resolve-save';
import type {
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
    (from.generation === undefined || row.avatar.summary.generation === from.generation) &&
    row.avatar.play.lastLinkID === from.lastLinkID
  );
}

export function writeRecords(row: Row, puts: LinksWrite['puts']) {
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
  const prefix = resolvePrefix(row.positions, lastStoredID, row.links[0]?.position ?? row.tip + 1);
  const avatar = row.avatar;
  const summary = avatar.summary;
  const stored = prefix.stored;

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
        (close.state === 'paid' && (!reset || (stored !== undefined && close.position <= stored)))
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

import type { RevealedNode } from '@vers/rules';
import type { Row, SavedClose, SavedSummary, SignInWrite, State } from '../types';
import { keepClose } from './keep-close';
import { updateClose } from './update-close';
import { writeNotices } from './write-notices';
import { writeRecords } from './write-records';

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

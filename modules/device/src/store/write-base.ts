import type { AvatarRow, Draft, Place, SavedClose, SignInWrite } from '../types';
import { buildNumber } from './build-number';
import { buildPlaceSweep } from './build-place-sweep';
import { collectOpenedRights } from './collect-opened-rights';
import { formatRowKey } from './format-row-key';
import { keepClose } from './keep-close';
import { updateClose } from './update-close';
import { writeNotices } from './write-notices';
import { writeRecords } from './write-records';

export function writeBase(
  draft: Draft,
  base: SignInWrite['bases'][number],
  old: AvatarRow | undefined,
  prefix: Place | null,
): AvatarRow {
  const identity = base.identity;
  const avatarID = identity.avatarID;
  const sent = base.sent;
  const same = old?.avatar.identity.historyID === identity.historyID;
  const plan = same ? old.avatar.play.plan : null;
  const incoming = base.play.plan;

  const play =
    plan && (!incoming || plan.number >= incoming.number) ? { ...base.play, plan } : base.play;

  const closes: Array<SavedClose> = [];

  for (const close of old?.avatar.summary.closes ?? []) {
    let retained = close;

    if (prefix && close.historyID === old?.avatar.identity.historyID) {
      if (close.position > prefix.position) {
        retained = updateClose(close, { state: 'lost' });
      } else if (close.state === 'unsent') {
        retained = updateClose(close, { state: 'stored' });
      }
    } else if (!prefix && !same && close.state === 'unsent') {
      const isStored = base.storedIDs?.includes(close.entryID) ?? false;

      retained = updateClose(close, { state: isStored ? 'stored' : 'lost' });
    }

    if (keepClose(retained)) {
      closes.push(retained);
    }
  }

  const summary = {
    generation: buildNumber(draft),
    absence: same ? old.avatar.summary.absence : null,
    closes,
  };

  draft.removes.push(
    { table: 'link', under: [avatarID] },
    { table: 'step', under: [avatarID] },
    { table: 'record', under: [avatarID] },
  );

  if (!same) {
    draft.removes.push({ table: 'fact', under: [avatarID] });
  }

  const tip: Place = (same ? (prefix ?? old.tip) : null) ?? { position: 0, playedMs: 0 };
  let origin = sent.lastStoredID === null ? tip : null;

  if (same && prefix) {
    origin = old.origin && old.origin.position <= prefix.position ? old.origin : null;

    draft.next = buildPlaceSweep(
      avatarID,
      (_linkID, place) => place.position > prefix.position,
      draft.next,
    );
  } else {
    draft.removes.push({ table: 'place', under: [avatarID] });

    if (sent.lastStoredID !== null) {
      draft.puts.push({ table: 'place', id: [avatarID, sent.lastStoredID], value: tip });
    }
  }

  for (const [index, step] of base.steps.entries()) {
    draft.puts.push({ table: 'step', id: [avatarID, index], value: step });
  }

  const oldRights = same ? old.rights : [];
  const gear = collectOpenedRights(base, oldRights, tip.position);

  draft.removes.push({
    table: 'fact',
    ids: oldRights.map((right) => [avatarID, formatRowKey({ kind: 'wear', id: right.itemID })]),
  });

  for (const fact of gear.facts) {
    draft.puts.push({ table: 'fact', id: [avatarID, formatRowKey(fact)], value: fact });
  }

  writeRecords(draft, avatarID, base.records);
  writeNotices(draft, base.notices);

  return {
    avatar: { identity, play, sent, summary },
    cutoffs: same ? old.cutoffs : [],
    origin,
    baseMs: tip.playedMs,
    stored: tip,
    tip,
    firstLink: tip.position + 1,
    shiftMs: 0,
    steps: base.steps.length,
    lastStepMs: base.steps.at(-1)?.atMs ?? 0,
    rights: gear.rights,
  };
}

import { hashReadFact } from '@vers/rules/contract';
import { match } from 'ts-pattern';
import { findUsableRight } from '../gear/find-usable-right';
import type { RightChange, SavedRight } from '../gear/types';
import type { AvatarRow, Draft } from '../types';
import { buildNumber } from './build-number';
import { formatRowKey } from './format-row-key';
import { isRightDue } from './is-right-due';

// null when the right has moved on since the change was decided
export function writeRight(draft: Draft, row: AvatarRow, change: RightChange): AvatarRow | null {
  if (change.kind === 'ask') {
    return writeAsked(draft, row, change.itemID);
  }

  const avatarID = row.avatar.identity.avatarID;
  const rightID = change.kind === 'answer' ? change.fact.rightID : change.rightID;
  const right = row.rights.find((candidate) => candidate.rightID === rightID);
  const next = right && resolveRight(row, right, change);

  if (!next) {
    return null;
  }

  if (change.kind === 'answer') {
    const fact = change.fact;

    draft.puts.push({ table: 'fact', id: [avatarID, formatRowKey(fact)], value: fact });
  }

  // from here the game may take the right back at any time, so no choice can use the item
  if (change.kind === 'return' && right.state === 'retired') {
    const key = formatRowKey({ kind: 'wear', id: right.itemID });

    draft.removes.push({ table: 'fact', ids: [[avatarID, key]] });
  }

  return {
    ...row,
    rights: row.rights.flatMap((candidate) => (candidate === right ? next : candidate)),
  };
}

function writeAsked(draft: Draft, row: AvatarRow, itemID: string): AvatarRow {
  const isKnown =
    findUsableRight(row.rights, itemID) !== undefined ||
    row.rights.some((right) => right.itemID === itemID && right.state === 'asked');

  if (isKnown) {
    return row;
  }

  const rightID = `${row.avatar.identity.historyID}/${buildNumber(draft)}`;
  const asked: SavedRight = { rightID, itemID, state: 'asked', hash: null, lastPosition: null };

  return { ...row, rights: [...row.rights, asked] };
}

function resolveRight(
  row: AvatarRow,
  right: SavedRight,
  change: Exclude<RightChange, { kind: 'ask' }>,
): ReadonlyArray<SavedRight> | null {
  const state = right.state;
  const lastPosition = right.lastPosition ?? row.tip.position;

  return match(change)
    .with({ kind: 'answer' }, (answer) =>
      state === 'asked' && answer.fact.id === right.itemID
        ? [{ ...right, state: 'ready' as const, hash: hashReadFact(answer.fact) }]
        : null,
    )
    .with({ kind: 'retire' }, () =>
      state === 'ready' ? [{ ...right, state: 'retired' as const, lastPosition }] : null,
    )
    .with({ kind: 'return' }, () =>
      isRightDue(right, row.stored.position)
        ? [{ ...right, state: 'returning' as const, lastPosition }]
        : null,
    )
    .with({ kind: 'finish' }, () =>
      state === 'returning' ? [{ ...right, state: 'returned' as const }] : null,
    )
    .with({ kind: 'drop' }, () => (state === 'asked' || state === 'returning' ? [] : null))
    .exhaustive();
}

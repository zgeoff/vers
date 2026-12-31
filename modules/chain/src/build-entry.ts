import { hashCanonical, stringifyCanonical } from '@vers/canonical-json';
import { buildStated } from './build-stated';
import { isID } from './ids/is-id';
import { isHash } from './is-hash';
import { sortUnique } from './sort-unique';
import type { Entry } from './types';

export const MAX_ENTRY_BYTES = 32 * 1024;

export function buildEntry(draft: Omit<Entry, 'id' | 'result'>): Entry {
  if (
    !isID(draft.avatarID) ||
    !isID(draft.historyID) ||
    (draft.previousID !== draft.historyID && !isHash(draft.previousID)) ||
    typeof draft.kind !== 'string' ||
    !['opens', 'closes', 'other'].includes(draft.role) ||
    !Number.isSafeInteger(draft.version) ||
    draft.version < 0 ||
    !Number.isSafeInteger(draft.playedMs) ||
    draft.playedMs < 0 ||
    !Number.isSafeInteger(draft.deviceAtMs)
  ) {
    throw new TypeError('Invalid entry envelope');
  }

  const facts = sortUnique(draft.facts, (fact) => fact.id).map((fact) => {
    if (
      typeof fact.id !== 'string' ||
      !/^[a-zA-Z0-9_-]+:[a-zA-Z0-9_/:-]+$/u.test(fact.id) ||
      !isHash(fact.hash)
    ) {
      throw new TypeError('Invalid fact reference');
    }

    return { id: fact.id, hash: fact.hash };
  });

  const stated = buildStated(draft.stated);
  const result = hashCanonical('stated', stated);

  const fields = {
    avatarID: draft.avatarID,
    historyID: draft.historyID,
    previousID: draft.previousID,
    version: draft.version,
    kind: draft.kind,
    role: draft.role,
    body: draft.body,
    facts,
    playedMs: draft.playedMs,
    result,
  };

  const entry = {
    ...fields,
    id: hashCanonical('entry', fields),
    stated,
    deviceAtMs: draft.deviceAtMs,
  };

  if (new TextEncoder().encode(stringifyCanonical(entry)).length > MAX_ENTRY_BYTES) {
    throw new RangeError('Entry exceeds 32 KiB');
  }

  return entry;
}

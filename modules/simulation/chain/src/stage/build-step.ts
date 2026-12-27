import { hashCanonical } from '@vers/canonical-json';
import { isHash } from '../is-hash';
import type { Step } from '../types';

export function buildStep(draft: Omit<Step, 'id'>): Step {
  if (
    !isHash(draft.openEntryID) ||
    !isHash(draft.previousID) ||
    !isHash(draft.result) ||
    !Number.isSafeInteger(draft.atMs) ||
    draft.atMs < 0
  ) {
    throw new TypeError('Invalid step');
  }

  const fields = {
    openEntryID: draft.openEntryID,
    previousID: draft.previousID,
    atMs: draft.atMs,
    result: draft.result,
  };

  return { ...fields, id: hashCanonical('step', fields) };
}

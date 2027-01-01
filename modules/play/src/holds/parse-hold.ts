import { isJson } from '@vers/canonical-json';
import type { Difference } from '../types';

interface StoredHold {
  readonly entryID: string;
  readonly differences: ReadonlyArray<Difference>;
}

export function parseHold(text: string | null): StoredHold {
  const value: unknown = JSON.parse(text ?? 'null');

  if (!isStoredHold(value)) {
    throw new Error('Invalid stored hold');
  }

  return { entryID: value.entryID, differences: value.differences };
}

function isStoredHold(value: unknown): value is StoredHold {
  return (
    typeof value === 'object' &&
    value !== null &&
    'entryID' in value &&
    typeof value.entryID === 'string' &&
    'differences' in value &&
    Array.isArray(value.differences) &&
    value.differences.every(isDifference)
  );
}

function isDifference(value: unknown) {
  return (
    typeof value === 'object' &&
    value !== null &&
    'path' in value &&
    typeof value.path === 'string' &&
    'proved' in value &&
    isJson(value.proved) &&
    'sent' in value &&
    isJson(value.sent)
  );
}

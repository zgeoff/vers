import type { Json } from '@vers/canonical-json';
import type { RecordKey } from './types';

export function parseRecordKey(stored: Json): RecordKey | undefined {
  if (
    stored === null ||
    typeof stored !== 'object' ||
    Array.isArray(stored) ||
    !('id' in stored) ||
    typeof stored['id'] !== 'string' ||
    !('kind' in stored) ||
    Object.keys(stored).length !== 2
  ) {
    return undefined;
  }

  if (stored['kind'] === 'node') {
    return { kind: 'node', id: stored['id'] };
  }

  return stored['kind'] === 'build' && stored['id'] === 'build'
    ? { kind: 'build', id: 'build' }
    : undefined;
}

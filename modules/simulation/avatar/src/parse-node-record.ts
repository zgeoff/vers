import type { Json } from '@vers/canonical-json';
import type { NodeRecord } from '@vers/rules';
import { SHAPE } from './constants';

export function parseNodeRecord(stored: Json | undefined): NodeRecord {
  if (stored === undefined) {
    return { shape: SHAPE, starts: 0, isCleared: false };
  }

  if (
    stored === null ||
    typeof stored !== 'object' ||
    Array.isArray(stored) ||
    !('shape' in stored) ||
    stored['shape'] !== SHAPE ||
    Object.keys(stored).length !== 3 ||
    typeof stored['starts'] !== 'number' ||
    !Number.isSafeInteger(stored['starts']) ||
    stored['starts'] < 0 ||
    typeof stored['isCleared'] !== 'boolean'
  ) {
    throw new TypeError('Invalid node record');
  }

  return { shape: SHAPE, starts: stored['starts'], isCleared: stored['isCleared'] };
}

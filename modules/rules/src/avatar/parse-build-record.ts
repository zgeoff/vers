import type { Json } from '@vers/canonical-json';
import { MAX_WORN } from '@vers/report';
import { SHAPE } from './constants';
import { isSlotID } from './is-slot-id';
import type { BuildRecord, WornItems } from './types';

export function parseBuildRecord(stored: Json | undefined): BuildRecord {
  if (stored === undefined) {
    return { shape: SHAPE, worn: {}, skillID: null };
  }

  if (
    stored === null ||
    typeof stored !== 'object' ||
    Array.isArray(stored) ||
    !('shape' in stored) ||
    stored['shape'] !== SHAPE ||
    Object.keys(stored).length !== 3 ||
    !isWorn(stored['worn']) ||
    !(stored['skillID'] === null || isName(stored['skillID']))
  ) {
    throw new TypeError('Invalid build record');
  }

  return { shape: SHAPE, worn: { ...stored['worn'] }, skillID: stored['skillID'] };
}

function isWorn(value: Json | undefined): value is WornItems {
  if (value === undefined || value === null || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }

  const slots = Object.entries(value);

  return (
    slots.length <= MAX_WORN && slots.every(([slot, itemID]) => isSlotID(slot) && isName(itemID))
  );
}

function isName(value: Json | undefined): value is string {
  return typeof value === 'string' && value !== '';
}

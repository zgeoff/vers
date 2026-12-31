import type { Json } from '@vers/canonical-json';
import { SHAPE } from './constants';
import type { BuildRecord } from './types';

export function parseBuildRecord(stored: Json | undefined): BuildRecord {
  if (stored === undefined) {
    return { shape: SHAPE, weapon: null, 'body-armour': null, skillID: null };
  }

  if (
    stored === null ||
    typeof stored !== 'object' ||
    Array.isArray(stored) ||
    !('shape' in stored) ||
    stored['shape'] !== SHAPE ||
    Object.keys(stored).length !== 4 ||
    !isChoice(stored['weapon']) ||
    !isChoice(stored['body-armour']) ||
    !isChoice(stored['skillID'])
  ) {
    throw new TypeError('Invalid build record');
  }

  return {
    shape: SHAPE,
    weapon: stored['weapon'],
    'body-armour': stored['body-armour'],
    skillID: stored['skillID'],
  };
}

function isChoice(value: Json | undefined): value is string | null {
  return value === null || (typeof value === 'string' && value !== '');
}

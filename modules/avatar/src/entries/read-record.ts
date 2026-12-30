import type { Json } from '@vers/canonical-json';
import { parseNodeRecord } from '../parse-node-record';
import type { RecordKey } from '../types';

export function readRecord(key: RecordKey, stored: Json): Json {
  if (key.kind !== 'node') {
    throw new TypeError('Unknown record kind');
  }

  return { ...parseNodeRecord(stored) };
}

import type { Json } from '@vers/canonical-json';
import { parseBuildRecord } from '../parse-build-record';
import { parseNodeRecord } from '../parse-node-record';
import type { RecordKey } from '../types';

export function readRecord(key: RecordKey, stored: Json): Json {
  return key.kind === 'build' ? { ...parseBuildRecord(stored) } : { ...parseNodeRecord(stored) };
}

import { hashFact } from '@vers/chain';
import type { SentFact } from './types';

// the hash that an entry names, taken by the device, the game and the replay service alike
export function hashReadFact(fact: SentFact): string {
  return fact.kind === 'wear'
    ? hashFact({ ...fact, lines: fact.lines.map((line) => ({ ...line })) })
    : hashFact({ ...fact });
}

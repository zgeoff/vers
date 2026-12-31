import { hashCanonical } from '@vers/canonical-json';
import type { Json } from '@vers/canonical-json';
import { isID } from './ids/is-id';

export function hashFact(fact: Json): string {
  if (
    typeof fact !== 'object' ||
    fact === null ||
    !('kind' in fact) ||
    !Object.hasOwn(fact, 'kind') ||
    !Object.hasOwn(fact, 'id') ||
    !isID(fact['kind']) ||
    typeof fact['id'] !== 'string' ||
    !/^[a-zA-Z0-9_/:-]+$/u.test(fact['id'])
  ) {
    throw new TypeError('Invalid fact identity');
  }

  return hashCanonical('fact', fact);
}

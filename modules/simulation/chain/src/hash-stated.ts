import { hashCanonical } from '@vers/canonical-json';
import { buildStated } from './build-stated';
import type { Stated } from './types';

export function hashStated(stated: Stated): string {
  return hashCanonical('stated', buildStated(stated));
}

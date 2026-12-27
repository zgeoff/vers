import { stringifyCanonical } from '@vers/canonical-json';
import { buildEntry } from './build-entry';
import type { Entry } from './types';

export function isEntryIntact(entry: Entry): boolean {
  try {
    const rebuilt = buildEntry(entry);

    return (
      stringifyCanonical({ ...entry, stated: { ...entry.stated } }) ===
      stringifyCanonical({ ...rebuilt, stated: { ...rebuilt.stated } })
    );
  } catch {
    return false;
  }
}

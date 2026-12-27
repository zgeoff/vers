import type { SQLValue } from './types';

export function checkValues(
  values: ReadonlyArray<unknown>,
): asserts values is ReadonlyArray<SQLValue> {
  for (const value of values) {
    if (value === null || typeof value === 'string' || value instanceof Uint8Array) {
      continue;
    }

    if (
      typeof value === 'number' &&
      Number.isFinite(value) &&
      (!Number.isInteger(value) || Number.isSafeInteger(value))
    ) {
      continue;
    }

    throw new TypeError('Invalid SQLite binding');
  }
}

interface RowRange {
  readonly under: readonly [] | readonly [string];
  readonly after?: number | string;
}

export function buildRange(rows: RowRange): IDBKeyRange {
  const lower = rows.after === undefined ? [...rows.under] : [...rows.under, rows.after];

  // IndexedDB sorts an array after every number and string, so this bound follows every ID in the group
  return IDBKeyRange.bound(lower, [...rows.under, []], rows.after !== undefined);
}

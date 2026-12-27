import { isHash } from '../is-hash';

export function formatDroppedItemID(
  closingEntryID: string,
  dropNumber: number,
  base: string,
): string {
  if (
    !isHash(closingEntryID) ||
    !Number.isSafeInteger(dropNumber) ||
    dropNumber < 0 ||
    !/^[A-Za-z0-9_/-]+$/u.test(base)
  ) {
    throw new TypeError('Invalid dropped item ID');
  }

  return `${closingEntryID}:${dropNumber}:${base}`;
}

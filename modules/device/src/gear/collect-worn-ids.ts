import type { BuildRecord } from '@vers/rules';

export function collectWornIDs(
  worn: Pick<BuildRecord, 'body-armour' | 'weapon'>,
): ReadonlyArray<string> {
  return [worn.weapon, worn['body-armour']].filter((itemID) => itemID !== null);
}

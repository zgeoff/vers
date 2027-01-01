import { readWorn } from '../play/read-worn';
import type { PlayStore } from '../types';
import type { SavedGear } from './types';

export async function readSavedGear(store: PlayStore, avatarID: string): Promise<SavedGear> {
  const worn = await readWorn(store, avatarID);

  const itemIDs = [worn.weapon, worn['body-armour']].filter((itemID) => itemID !== null);

  const facts = await store.readFacts(
    avatarID,
    itemIDs.map((id) => ({ kind: 'wear', id })),
  );

  const records = await store.readRecords(avatarID, [{ kind: 'build', id: 'build' }]);

  return { worn, facts, records };
}

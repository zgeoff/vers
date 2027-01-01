import { collectWornIDs, parseBuildRecord } from '@vers/rules/contract';
import { isUsableRight } from '../gear/is-usable-right';
import type { PlayStore } from '../types';
import type { SavedGear } from './types';

export async function readSavedGear(store: PlayStore, avatarID: string): Promise<SavedGear> {
  const key = { kind: 'build', id: 'build' } as const;

  const records = await store.readRecords(avatarID, [key]);

  const build = parseBuildRecord(records.read(key));

  const facts = await store.readFacts(
    avatarID,
    collectWornIDs(build.worn).map((id) => ({ kind: 'wear', id })),
  );

  const rights = await store.readRights(avatarID);

  const shown = {
    worn: build.worn,
    skillID: build.skillID,
    readyItemIDs: rights.filter((right) => isUsableRight(right)).map((right) => right.itemID),
  };

  return { shown, facts, records };
}

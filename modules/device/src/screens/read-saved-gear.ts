import { collectWornIDs, parseBuildRecord } from '@vers/rules/contract';
import { isUsableRight } from '../gear/is-usable-right';
import type { PlayStore } from '../types';
import type { SavedGear } from './types';

export async function readSavedGear(store: PlayStore, avatarID: string): Promise<SavedGear> {
  const key = { kind: 'build', id: 'build' } as const;

  const records = await store.readRecords(avatarID, [key]);

  const build = parseBuildRecord(records.read(key));

  const rights = await store.readRights(avatarID);

  const usable = rights.filter((right) => isUsableRight(right));

  const itemIDs = new Set([...collectWornIDs(build.worn), ...usable.map((right) => right.itemID)]);

  const facts = await store.readFacts(
    avatarID,
    [...itemIDs].map((id) => ({ kind: 'wear', id })),
  );

  const shown = {
    worn: build.worn,
    skillID: build.skillID,
    ready: usable.flatMap((right) => {
      const fact = facts.read({ kind: 'wear', id: right.itemID });

      return fact?.kind === 'wear'
        ? [{ itemID: fact.id, class: fact.class, lines: fact.lines }]
        : [];
    }),
  };

  return { shown, facts, records };
}

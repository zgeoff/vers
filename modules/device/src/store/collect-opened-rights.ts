import type { WearFact } from '@vers/rules';
import { hashReadFact, parseBuildRecord, parseRecordKey } from '@vers/rules/contract';
import { collectWornIDs } from '../gear/collect-worn-ids';
import type { SavedRight } from '../gear/types';
import type { BaseWrite } from '../types';

interface OpenedGear {
  readonly facts: ReadonlyArray<WearFact>;
  readonly rights: ReadonlyArray<SavedRight>;
}

// The device goes on with what the avatar wears, and returns every other right that the game or the
// save still has.
export function collectOpenedRights(
  base: Pick<BaseWrite, 'gear' | 'records'>,
  saved: ReadonlyArray<SavedRight>,
  lastPosition: number,
): OpenedGear {
  const record = base.records.find((put) => parseRecordKey(put.key)?.kind === 'build');
  const build = parseBuildRecord(record?.value ?? undefined);
  const gear = base.gear ?? [];

  const facts = collectWornIDs(build).flatMap(
    (itemID) => gear.find((fact) => fact.id === itemID) ?? [],
  );

  const known = new Set(gear.map((fact) => fact.rightID));

  const old = saved.filter((right) => right.state !== 'returned' && !known.has(right.rightID));

  const giveBack = (right: Pick<SavedRight, 'hash' | 'itemID' | 'rightID'>): SavedRight => ({
    ...right,
    state: 'returning',
    lastPosition,
  });

  return {
    facts,
    rights: [
      ...gear.map((fact): SavedRight => {
        const rightID = fact.rightID;
        const itemID = fact.id;
        const hash = hashReadFact(fact);

        return facts.includes(fact)
          ? { rightID, itemID, hash, state: 'ready', lastPosition: null }
          : giveBack({ rightID, itemID, hash });
      }),
      ...old.map((right) => giveBack(right)),
    ],
  };
}

import type { FightMoment, FighterSnapshot } from '@vers/fight';
import { resolveEffectStats } from '@vers/rules/contract';
import invariant from 'tiny-invariant';
import type { PlayedFight } from '../types';

// an effect's ID is the first part of each of its stats
const effectIDs = new Set(resolveEffectStats().map((stat) => stat.split('/', 1)[0]));

// Adds up the life that each kind of fighter took, by the skill or the effect that took it.
export function createDamageLog(readFighters: () => ReadonlyArray<FighterSnapshot>) {
  const actors = new Map<string, string>();
  const damage = new Map<string, PlayedFight['damage'][number]>();

  const onMoment = (moment: FightMoment) => {
    if (moment.kind === 'enemies-arrived') {
      for (const fighter of readFighters()) {
        const isNamesake = fighter.kind === 'avatar' && fighter.id !== 'avatar-0';
        const name = isNamesake ? 'enemy/avatar' : fighter.kind;

        actors.set(fighter.id, name);
      }
    }

    if (moment.kind !== 'hit-finished' && moment.kind !== 'hurt') {
      return;
    }

    const fighterID = moment.kind === 'hurt' ? moment.by : moment.hit.by;
    const by = actors.get(fighterID);

    invariant(by !== undefined, 'Unknown damage source');

    const source = moment.kind === 'hurt' ? moment.effect : moment.hit.skill;
    const isNamesake = moment.kind === 'hit-finished' && effectIDs.has(source);
    const from = isNamesake ? `skill/${source}` : source;
    const key = JSON.stringify([by, from]);
    const lostMilli = (damage.get(key)?.lostMilli ?? 0) + moment.lost.lostMilli;

    damage.set(key, { by, from, lostMilli });
  };

  return { onMoment, collectDamage: () => [...damage.values()] };
}

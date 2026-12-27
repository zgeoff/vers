import invariant from 'tiny-invariant';
import type { FighterSnapshot } from '../types';
import type { Fighter } from './types';

export function buildSnapshot(fighter: Fighter, atUs: number, running: boolean): FighterSnapshot {
  const skill = fighter.skills[fighter.skill];

  invariant(skill);

  const alive = fighter.lifeMilli > 0;

  return {
    id: fighter.id,
    kind: fighter.kind,
    level: fighter.level,
    lifeMilli: fighter.lifeMilli,
    maxLifeMilli: fighter.maxLifeMilli,
    next: {
      skillID: skill.id,
      progressPerMille: Math.min(
        1000,
        Math.floor((atUs - fighter.readyAtUs + skill.attackMs * 1000) / skill.attackMs),
      ),
      readyAtMs: alive && running ? toMs(fighter.readyAtUs) : null,
    },
    effects: alive
      ? fighter.copies
          .filter((copy) => copy.isActive())
          .map((copy) => ({ id: copy.id, wakesAtMs: copy.wake ? toMs(copy.wake.atUs) : null }))
      : [],
  };
}

export function toMs(atUs: number) {
  return Math.floor((atUs + 999) / 1000);
}

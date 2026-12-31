import type { FightSample } from '@vers/rules';
import invariant from 'tiny-invariant';
import type { Sample } from '../types';

export function toSample(result: Extract<FightSample, { kind: 'played' }>): Sample {
  const outcome = result.outcome;
  const end = outcome.end === 'won' ? 'won' : outcome.cause;

  invariant(end);

  return {
    end,
    seconds: outcome.atMs / 1000,
    lifeLeftPercent: (result.lifeMilli * 100) / result.maxLifeMilli,
    chargedMs: result.chargedMs,
    xp: result.xpChange,
    damage: result.damage.map((line) => ({
      by: line.by,
      from: line.from,
      points: line.lostMilli / 1000,
    })),
    drops: result.drops.reduce(
      (total, line) =>
        total + (line.rolls * line.chanceMillionths * (line.least + line.most)) / 2_000_000,
      0,
    ),
  };
}

import { buildEncounter, buildHalfwayXP, buildStartingAvatar, pickStageXP } from '@vers/avatar';
import { createStage } from '@vers/fight';
import { createEffects } from './effects.generated';
import type { ContentDocument, FightSample, FightSampleInput } from './types';

export function runFightSample(input: FightSampleInput): FightSample {
  const malformed = { kind: 'refused', reason: 'malformed' } as const;

  if (
    input === null ||
    typeof input !== 'object' ||
    Object.keys(input).length !== 5 ||
    !['content', 'activity', 'pool', 'difficulty', 'fightSeed'].every((name) =>
      Object.hasOwn(input, name),
    ) ||
    typeof input.fightSeed !== 'string' ||
    !/^[a-f0-9]{32}$/u.test(input.fightSeed) ||
    typeof input.activity !== 'string' ||
    !/^[A-Za-z0-9_-]+$/u.test(input.activity) ||
    (input.difficulty !== 1 && input.difficulty !== 100)
  ) {
    return malformed;
  }

  const content = input.content;

  if (
    content === null ||
    typeof content !== 'object' ||
    !Array.isArray(input.content.activities) ||
    !Array.isArray(input.content.encounter?.pools)
  ) {
    return malformed;
  }

  const activity = content.activities.find((candidate) => candidate.id === input.activity);

  if (!activity) {
    return { kind: 'refused', reason: 'unknown-activity' };
  }

  const pool = content.encounter.pools.find((candidate) => candidate.id === input.pool);

  if (!pool) {
    return malformed;
  }

  const xp = buildHalfwayXP(input.difficulty);
  const encounter = buildEncounter(content, pool, input.difficulty, input.fightSeed);
  const effects = createEffects();

  const effectIDs = new Set<string>(effects.map((effect) => effect.id));
  const actors = new Map([['avatar-0', 'avatar']]);

  for (const [wave, enemies] of encounter.waves.entries()) {
    for (const [slot, enemy] of enemies.entries()) {
      const by = enemy.kind === 'avatar' ? 'enemy/avatar' : enemy.kind;

      actors.set(`wave-${wave}-enemy-${slot}`, by);
    }
  }

  const damage = new Map<string, { by: string; from: string; lostMilli: number }>();

  const stage = createStage(
    effects,
    {
      avatars: [buildStartingAvatar(content, xp)],
      encounter,
      maximumMs: activity.maximumMs,
      seed: input.fightSeed,
    },
    {
      onMoment(moment) {
        if (moment.kind !== 'hit-finished' && moment.kind !== 'hurt') {
          return;
        }

        const actor = moment.kind === 'hurt' ? moment.by : moment.hit.by;
        const by = actors.get(actor);

        if (by === undefined) {
          throw new Error('Unknown damage source');
        }

        const source = moment.kind === 'hurt' ? moment.effect : moment.hit.skill;

        const from =
          moment.kind === 'hit-finished' && effectIDs.has(source) ? `skill/${source}` : source;

        const key = JSON.stringify([by, from]);
        const lostMilli = (damage.get(key)?.lostMilli ?? 0) + moment.lost.lostMilli;

        damage.set(key, { by, from, lostMilli });
      },
    },
  );

  stage.advance(activity.maximumMs);

  const outcome = stage.readOutcome();
  const [avatar] = stage.readSnapshot().fighters;

  if (!avatar) {
    throw new Error('Missing sample avatar');
  }

  const chargedMs = activity.startCostMs + outcome.atMs;

  if (!Number.isSafeInteger(chargedMs)) {
    return malformed;
  }

  return {
    kind: 'played',
    outcome,
    lifeMilli: avatar.lifeMilli,
    maxLifeMilli: avatar.maxLifeMilli,
    chargedMs,
    xpChange: pickStageXP(xp, input.difficulty, outcome),
    damage: [...damage.values()],
    drops: outcome.total.drops.flatMap((group) =>
      collectChances(content, group.enemy, group.count),
    ),
  };
}

function collectChances(content: ContentDocument, enemy: string, rolls: number) {
  const gives = content.drops.find((group) => group.enemy === enemy)?.gives ?? [];

  return gives
    .filter((line) => line.needs === null)
    .map((line) => ({
      rolls,
      chanceMillionths: line.chance,
      least: line.kind === 'count' ? line.least : 1,
      most: line.kind === 'count' ? line.most : 1,
    }));
}

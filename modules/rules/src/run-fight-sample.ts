import { createStage } from '@vers/fight';
import type { FightMoment, Stage, StageInput } from '@vers/fight';
import { buildEncounter, buildHalfwayXP, buildStartingAvatar, pickStageXP } from './avatar/index';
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

  return runSample(input, buildHalfwayXP(input.difficulty));
}

interface WorkshopOptions {
  readonly avatar: StageInput['avatars'][number];
  readonly onMoment: ((moment: FightMoment) => void) | undefined;
  readonly start: (...args: Parameters<typeof createStage>) => Stage | null;
}

type SampleInput = Omit<FightSampleInput, 'difficulty'> & { readonly difficulty: number };

export function runSample(input: SampleInput, xp: number, workshop?: WorkshopOptions): FightSample {
  const malformed = { kind: 'refused', reason: 'malformed' } as const;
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

  const start = workshop?.start ?? createStage;

  const stage = start(
    effects,
    {
      avatars: [workshop?.avatar ?? buildStartingAvatar(content, xp)],
      encounter,
      maximumMs: activity.maximumMs,
      seed: input.fightSeed,
    },
    {
      onMoment(moment) {
        if (moment.kind !== 'hit-finished' && moment.kind !== 'hurt') {
          workshop?.onMoment?.(moment);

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
        workshop?.onMoment?.(moment);
      },
    },
  );

  if (!stage) {
    return malformed;
  }

  stage.advance(activity.maximumMs);

  const outcome = stage.readOutcome();
  const [fighter] = stage.readSnapshot().fighters;

  if (!fighter) {
    throw new Error('Missing sample avatar');
  }

  const chargedMs = activity.startCostMs + outcome.atMs;

  if (!Number.isSafeInteger(chargedMs)) {
    return malformed;
  }

  return {
    kind: 'played',
    outcome,
    lifeMilli: fighter.lifeMilli,
    maxLifeMilli: fighter.maxLifeMilli,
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

export function hasPlayableEnemies(input: Pick<SampleInput, 'content' | 'pool' | 'difficulty'>) {
  const encounter = input.content.encounter;
  const pool = encounter.pools.find((entry) => entry.id === input.pool);

  if (!pool) {
    return false;
  }

  const tuning = {
    ...encounter.tuning,
    waveCountMin: 1,
    waveCountMax: 1,
    waveSizeMin: 1,
    waveSizeMax: 1,
  };

  const content = { ...input.content, encounter: { ...encounter, tuning } };

  // Check even a rare enemy before sampling. A single-entry pool uses the real
  // difficulty scaling without relying on a particular roll.
  for (const entry of pool.entries) {
    const enemy = encounter.archetypes.find((candidate) => candidate.id === entry.archetypeID);

    if (!enemy || !enemy.lines.some((line) => line.stat === 'fight/life' && line.amount < 0)) {
      continue;
    }

    const sample = buildEncounter(
      content,
      { ...pool, entries: [entry] },
      input.difficulty,
      '0'.repeat(32),
    );

    const lines = sample.waves[0]?.[0]?.lines ?? [];

    const life = lines.reduce(
      (sum, line) => (line.stat === 'fight/life' ? sum + line.amount : sum),
      0,
    );

    if (life < 1000) {
      return false;
    }
  }

  return true;
}

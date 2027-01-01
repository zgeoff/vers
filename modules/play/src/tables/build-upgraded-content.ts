// The published content as the wipe-9 migration leaves it. A migration never imports today's code, so
// this copies what it changes. The release checks the live content through it before the deploy,
// because the game migrates its content only once the new image starts.
export function buildUpgradedContent(document: object): object {
  if (!hasFixedHits(document)) {
    return document;
  }

  const encounter = document.encounter;
  const { difficultyScalingFactor: factor, ...tuning } = encounter.tuning;
  const isLifeTitled = document.stats.some((stat) => stat.name === 'fight/life');

  return {
    ...document,
    avatar: { lines: [{ stat: 'fight/life', amount: 200_000, perLevel: 20_000 }] },
    stats: [
      ...document.stats,
      ...(isLifeTitled ? [] : [{ name: 'fight/life', title: 'life', unit: 'points' }]),
    ],
    encounter: {
      ...encounter,
      archetypes: encounter.archetypes.map((enemy) => buildRangedEnemy(enemy, factor)),
      tuning: { ...tuning, growthPercent: 100 },
    },
    gear: {
      ...document.gear,
      skills: document.gear.skills.map((skill) => buildRangedSkill(skill, 1)),
    },
  };
}

interface FixedSkill {
  readonly damageMilli: number;
}

interface FixedEnemy {
  readonly baseLife: number;
  readonly baseXP: number;
  readonly skills: ReadonlyArray<FixedSkill>;
}

interface FixedContent {
  readonly stats: ReadonlyArray<{ readonly name: string }>;
  readonly encounter: {
    readonly archetypes: ReadonlyArray<FixedEnemy>;
    readonly tuning: { readonly difficultyScalingFactor: number };
  };
  readonly gear: { readonly skills: ReadonlyArray<FixedSkill> };
}

function hasFixedHits(document: unknown): document is FixedContent {
  return (
    typeof document === 'object' &&
    document !== null &&
    !('avatar' in document) &&
    'stats' in document &&
    'gear' in document &&
    'encounter' in document
  );
}

function buildRangedEnemy(enemy: FixedEnemy, factor: number) {
  return {
    ...enemy,
    baseLife: enemy.baseLife * factor,
    baseXP: enemy.baseXP * factor,
    skills: enemy.skills.map((skill) => buildRangedSkill(skill, factor)),
  };
}

function buildRangedSkill(skill: FixedSkill, factor: number) {
  const { damageMilli, ...rest } = skill;

  return { ...rest, leastMilli: damageMilli * factor, mostMilli: damageMilli * factor };
}

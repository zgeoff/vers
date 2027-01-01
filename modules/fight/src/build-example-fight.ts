import type { StatLine } from '@vers/stats';
import { match } from 'ts-pattern';
import { buildFighter } from './internal/build-fighter';
import type { ArrivalsDefinition, EncounterDefinition, ExampleFight } from './types';

interface ExampleEnemy {
  readonly kind: string;
  readonly lines: ReadonlyArray<StatLine>;
}

interface Example {
  readonly name: string;
  readonly avatar: ReadonlyArray<StatLine>;
  readonly encounter:
    | { readonly kind: 'waves'; readonly waves: ReadonlyArray<ReadonlyArray<ExampleEnemy>> }
    | (Omit<ArrivalsDefinition, 'enemies'> & { readonly enemies: ReadonlyArray<ExampleEnemy> });
}

export function buildExampleFight(example: Example): ExampleFight {
  const build = buildSetup(example.avatar);
  const lifeMilli = buildFighter(build, 'avatar-0').lifeMilli;

  return {
    name: example.name,
    input: {
      avatars: [{ build, condition: { lifeMilli } }],
      encounter: buildEncounter(example.encounter),
      seed: '6a4f12f57f350326fb569913988c2cfe',
      maximumMs: 7_200_000,
    },
  };
}

function buildSetup(lines: ReadonlyArray<StatLine>) {
  return {
    level: 1,
    lines: [{ stat: 'fight/life', amount: 100_000 }, ...lines],
    skills: [{ id: 'weapon', leastMilli: 10_000, mostMilli: 10_000, attackMs: 1000 }],
  } as const;
}

function buildEncounter(encounter: Example['encounter']): EncounterDefinition {
  return match(encounter)
    .with({ kind: 'waves' }, (definition) => ({
      kind: definition.kind,
      waves: definition.waves.map((wave) => wave.map((enemy) => buildEnemy(enemy))),
    }))
    .with({ kind: 'arrivals' }, (definition) => ({
      ...definition,
      enemies: definition.enemies.map((enemy) => buildEnemy(enemy)),
    }))
    .exhaustive();
}

function buildEnemy(enemy: ExampleEnemy) {
  return { ...buildSetup(enemy.lines), kind: enemy.kind, xp: 1 };
}

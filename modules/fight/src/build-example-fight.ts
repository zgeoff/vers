import type { StatLine } from '@vers/stats';
import { buildFighter } from './internal/build-fighter';
import type { EncounterDefinition, ExampleFight } from './types';

interface ExampleEnemy {
  readonly kind: string;
  readonly lines: ReadonlyArray<StatLine>;
}

type WithExamples<Definition> = Definition extends EncounterDefinition
  ? Omit<Definition, 'groups'> & {
      readonly groups: ReadonlyArray<ReadonlyArray<ExampleEnemy>>;
    }
  : never;

interface Example {
  readonly name: string;
  readonly avatar: ReadonlyArray<StatLine>;
  readonly encounter: WithExamples<EncounterDefinition>;
}

export function buildExampleFight(example: Example): ExampleFight {
  const build = buildSetup(example.avatar);
  const lifeMilli = buildFighter(build, 'avatar-0').lifeMilli;

  return {
    name: example.name,
    input: {
      avatars: [{ build, condition: { lifeMilli } }],
      encounter: {
        ...example.encounter,
        groups: example.encounter.groups.map((group) => group.map((enemy) => buildEnemy(enemy))),
      },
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

function buildEnemy(enemy: ExampleEnemy) {
  return { ...buildSetup(enemy.lines), kind: enemy.kind, xp: 1 };
}

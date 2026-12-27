import type { StatLine } from '@vers/stats';
import { buildFighter } from './internal/build-fighter';
import type { ExampleFight } from './types';

interface Example {
  readonly name: string;
  readonly avatar: ReadonlyArray<StatLine>;
  readonly waves: ReadonlyArray<
    ReadonlyArray<{ readonly kind: string; readonly lines: ReadonlyArray<StatLine> }>
  >;
}

export function buildExampleFight(example: Example): ExampleFight {
  const build = buildSetup(example.avatar);
  const lifeMilli = buildFighter(build, 'avatar-0').lifeMilli;

  return {
    name: example.name,
    input: {
      avatars: [{ build, condition: { lifeMilli } }],
      encounter: {
        waves: example.waves.map((wave) =>
          wave.map((enemy) => ({ ...buildSetup(enemy.lines), kind: enemy.kind, xp: 1 })),
        ),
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
    skills: [{ id: 'weapon', damageMilli: 10_000, attackMs: 1000 }],
  } as const;
}

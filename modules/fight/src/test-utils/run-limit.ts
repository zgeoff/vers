import invariant from 'tiny-invariant';
import { defineEffect } from '../define-effect';
import { createLoop } from '../internal/create-loop';

export function runLimit(limit: 'entries' | 'calls') {
  const effects = Array.from({ length: limit === 'calls' ? 40 : 0 }, (_, index) => {
    const id = `example-${index}` as const;

    return defineEffect({ id, stats: [`${id}/chance`], start: 0, react: () => null });
  });

  const build = {
    level: 1,
    lines: [],
    skills: [{ id: 'weapon', leastMilli: 0, mostMilli: 0, attackMs: 25 }],
  };

  const run = createLoop(effects, {
    avatars: [{ build, condition: { lifeMilli: 1000 } }],
    encounter: { kind: 'waves', groups: [[{ ...build, kind: 'wolf', xp: 1 }]] },
    maximumMs: 7_200_000,
    seed: '6a4f12f57f350326fb569913988c2cfe',
  });

  run.stage.advance(7_200_000);

  invariant(run.stage.readOutcome().cause === 'event-limit');

  const reached =
    limit === 'entries' ? run.work.entries === 1_000_000 : run.work.calls === 10_000_000;

  invariant(reached);

  return run.work;
}

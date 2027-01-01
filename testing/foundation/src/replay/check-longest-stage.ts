import assert from 'node:assert/strict';
import type { Replay } from '@vers/play/contract';
import { runReplay } from '@vers/rules/fixtures';

type Fight = Parameters<Replay['play']>[0];

type FixtureInput = Parameters<typeof runReplay>;

// Nobody dies in two hours, the longest that content allows, with ten hits taken each second.
export async function checkLongestStage(
  play: Replay['play'],
  rules: FixtureInput[0],
  input: FixtureInput[1],
  start: Fight,
) {
  const encounter = input.content.encounter;

  const archetypes = encounter.archetypes.map((enemy) => ({
    ...enemy,
    baseLife: 1_000_000,
    skills: enemy.skills.map((skill) => ({ ...skill, attackMs: 100, leastMilli: 1, mostMilli: 1 })),
  }));

  const content = {
    ...input.content,
    activities: input.content.activities.map((activity) => ({ ...activity, maximumMs: 7_200_000 })),
    encounter: { ...encounter, archetypes },
  };

  const fight = runReplay(rules, { ...input, content });

  const opened = await play({ ...start, entry: { ...start.entry, ...fight.opening, content } });

  assert.equal(opened.kind, 'proved');

  const proved = await play({
    ...start,
    settled: opened.state,
    entry: { ...fight.closing, nodes: [], gear: [], content, steps: fight.steps },
    stageKey: new Uint8Array(32),
  });

  // the service stops a run after 15 seconds, and answers that it stopped
  assert.equal(fight.closing.playedMs, 7_200_000);
  assert.equal(proved.kind, 'proved');
}

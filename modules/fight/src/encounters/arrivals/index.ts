import invariant from 'tiny-invariant';
import { z } from 'zod/mini';
import { defineEncounter } from '../define-encounter';

const MOST_ARRIVALS = 999;

// One enemy at a time, whether or not the last one is dead, until the time runs out.
export function createArrivals() {
  return defineEncounter({
    kind: 'arrivals',
    buildPolicy: () =>
      z
        .strictObject({
          kind: z.literal('arrivals'),
          everyMs: buildDuration(),
          lastsMs: buildDuration(),
        })
        .check(z.refine((value) => countArrivals(value) <= MOST_ARRIVALS)),
    buildSchema: (groups) =>
      z.strictObject({
        kind: z.literal('arrivals'),
        groups,
        everyMs: buildDuration(),
        lastsMs: buildDuration(),
      }),
    measure(policy) {
      const count = countArrivals(policy);

      return { mostGroups: count, mostEnemies: count, lastsMs: policy.lastsMs };
    },
    roll: (policy, rolls) => ({
      ...policy,
      groups: rolls.rollEnemies(countArrivals(policy)).map((enemy) => [enemy]),
    }),
    start(definition, maximumMs) {
      const lastsMs = definition.lastsMs;

      invariant(
        definition.groups.every((group) => group.length === 1),
        'Expected one enemy at a time',
      );

      invariant(isDuration(definition.everyMs), 'Invalid time between arrivals');
      invariant(isDuration(lastsMs) && lastsMs <= maximumMs, 'Invalid encounter duration');

      return 0;
    },
    pickNext(definition, arrived: number, now) {
      const groups = definition.groups;
      const everyUs = definition.everyMs * 1000;
      const lastsUs = definition.lastsMs * 1000;

      if (now.atUs >= lastsUs) {
        return { state: arrived, arrivals: [], askAgainAtUs: null, isOver: true };
      }

      const group = now.atUs >= arrived * everyUs ? groups[arrived] : undefined;
      const state = group ? arrived + 1 : arrived;
      const nextUs = state < groups.length ? state * everyUs : lastsUs;

      return {
        state,
        arrivals: group ?? [],
        askAgainAtUs: Math.min(nextUs, lastsUs),
        isOver: false,
      };
    },
    formatProgress(definition, _, now) {
      const leftUs = Math.max(0, definition.lastsMs * 1000 - now.atUs);

      return `${Math.ceil(leftUs / 1_000_000)} s left`;
    },
  });
}

const LONGEST_MS = 7_200_000;

function buildDuration() {
  return z.int().check(z.minimum(1), z.maximum(LONGEST_MS));
}

function countArrivals(policy: Readonly<{ everyMs: number; lastsMs: number }>) {
  return Math.ceil(policy.lastsMs / policy.everyMs);
}

function isDuration(timeMs: number) {
  return Number.isInteger(timeMs) && timeMs > 0 && timeMs <= LONGEST_MS;
}

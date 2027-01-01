import { z } from 'zod/mini';
import { defineEncounter } from '../../encounters/define-encounter';

type AmbushState = 'hidden' | 'sprung';

// A kind of fight that only tests have. Every enemy arrives at once, some time after the start.
export function createAmbush() {
  return defineEncounter({
    kind: 'ambush',
    buildPolicySchema: () =>
      z.strictObject({ ...buildShape(), size: z.int().check(z.minimum(1), z.maximum(9)) }),
    buildSchema: (groups) => z.strictObject({ ...buildShape(), groups }),
    measure: (policy) => ({ mostGroups: 1, mostEnemies: policy.size, lastsMs: null }),
    roll: (policy, rolls) => ({
      kind: policy.kind,
      afterMs: policy.afterMs,
      groups: [rolls.rollEnemies(policy.size)],
    }),
    start: (): AmbushState => 'hidden',
    pickNext(definition, state: AmbushState, now) {
      const afterUs = definition.afterMs * 1000;
      const isSprung = state === 'hidden' && now.atUs >= afterUs;

      return {
        state: isSprung ? 'sprung' : state,
        arrivals: isSprung ? definition.groups.flat() : [],
        askAgainAtUs: now.atUs < afterUs ? afterUs : null,
        isOver: state === 'sprung' && now.enemiesLiving === 0,
      };
    },
    formatProgress: (definition, state) =>
      state === 'sprung' ? 'Ambushed' : `An ambush waits for ${definition.afterMs} ms`,
  });
}

function buildShape() {
  const afterMs = z.int().check(z.minimum(1), z.maximum(60_000));

  return { kind: z.literal('ambush'), afterMs };
}

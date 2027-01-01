import { z } from 'zod/mini';
import { defineEncounter } from '../define-encounter';

// One group after another. The next arrives once the last enemy is dead.
export function createWaves() {
  return defineEncounter({
    kind: 'waves',
    buildPolicy: buildPolicySchema,
    buildSchema: (groups) => z.strictObject({ kind: z.literal('waves'), groups }),
    measure: (policy) => ({
      mostGroups: policy.waveCountMax,
      mostEnemies: policy.waveCountMax * policy.waveSizeMax,
      lastsMs: null,
    }),
    roll(policy, rolls) {
      const count = rolls.rollRange(policy.waveCountMin, policy.waveCountMax);

      const groups = Array.from({ length: count }, () =>
        rolls.rollEnemies(rolls.rollRange(policy.waveSizeMin, policy.waveSizeMax)),
      );

      return { kind: policy.kind, groups };
    },
    start: () => 0,
    pickNext(definition, arrived: number, now) {
      const wave = now.enemiesLiving === 0 ? definition.groups[arrived] : undefined;

      return {
        state: wave ? arrived + 1 : arrived,
        arrivals: wave ?? [],
        askAgainAtUs: null,
        isOver: now.enemiesLiving === 0 && !wave,
      };
    },
    formatProgress(definition, arrived, now) {
      const cleared = now.enemiesLiving === 0 ? arrived : arrived - 1;

      return `${cleared} of ${definition.groups.length} waves cleared`;
    },
    formatWin: () => 'Every wave is down',
  });
}

function buildPolicySchema() {
  const waveCount = z.int().check(z.minimum(1), z.maximum(999));
  const waveSize = z.int().check(z.minimum(1), z.maximum(2 ** 32 - 1));

  return z
    .strictObject({
      kind: z.literal('waves'),
      waveCountMin: waveCount,
      waveCountMax: waveCount,
      waveSizeMin: waveSize,
      waveSizeMax: waveSize,
    })
    .check(
      z.refine(
        (value) =>
          value.waveCountMin <= value.waveCountMax && value.waveSizeMin <= value.waveSizeMax,
      ),
    );
}

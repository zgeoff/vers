import invariant from 'tiny-invariant';
import type { WavesDefinition } from '../../types';
import type { EncounterKind } from '../types';

export function createWaves(): EncounterKind<WavesDefinition, number> {
  return {
    start(definition) {
      const count = definition.waves.length;

      invariant(count > 0 && count <= 999, 'Expected 1 to 999 waves');

      invariant(
        definition.waves.every((wave) => wave.length > 0),
        'Empty wave',
      );

      return 0;
    },
    collectEnemies: (definition) => definition.waves.flat(),
    pickNext(definition, arrived, now) {
      const wave = now.enemiesLiving === 0 ? definition.waves[arrived] : undefined;

      return {
        state: wave ? arrived + 1 : arrived,
        arrivals: wave ?? [],
        askAgainAtUs: null,
        isOver: now.enemiesLiving === 0 && !wave,
      };
    },
    view: (definition, arrived) => ({
      kind: 'waves',
      group: arrived - 1,
      groups: definition.waves.length,
    }),
  };
}

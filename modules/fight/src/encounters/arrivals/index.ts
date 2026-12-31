import invariant from 'tiny-invariant';
import type { ArrivalsDefinition } from '../../types';
import type { EncounterKind } from '../types';

export function createArrivals(): EncounterKind<ArrivalsDefinition, number> {
  return {
    start(definition, maximumMs) {
      const count = definition.enemies.length;
      const lastsMs = definition.lastsMs;

      invariant(count > 0 && count <= 999, 'Expected 1 to 999 enemies');
      invariant(isDuration(definition.everyMs), 'Invalid time between arrivals');
      invariant(isDuration(lastsMs) && lastsMs <= maximumMs, 'Invalid encounter duration');

      return 0;
    },
    collectEnemies: (definition) => definition.enemies,
    pickNext(definition, arrived, now) {
      const everyUs = definition.everyMs * 1000;
      const lastsUs = definition.lastsMs * 1000;

      if (now.atUs >= lastsUs) {
        return { state: arrived, arrivals: [], askAgainAtUs: null, isOver: true };
      }

      const enemy = now.atUs >= arrived * everyUs ? definition.enemies[arrived] : undefined;
      const state = enemy ? arrived + 1 : arrived;
      const nextUs = state < definition.enemies.length ? state * everyUs : lastsUs;

      return {
        state,
        arrivals: enemy ? [enemy] : [],
        askAgainAtUs: Math.min(nextUs, lastsUs),
        isOver: false,
      };
    },
    view: (definition, arrived) => ({
      kind: 'arrivals',
      group: arrived - 1,
      endsAtMs: definition.lastsMs,
    }),
  };
}

function isDuration(timeMs: number) {
  return Number.isInteger(timeMs) && timeMs > 0 && timeMs <= 7_200_000;
}

import type { Json } from '@vers/canonical-json';
import invariant from 'tiny-invariant';
import type { Copy } from './internal/types';
import type { EffectDefinition, FightEffect } from './types';

interface Defined extends FightEffect {
  readonly createCopy: () => Copy;
}

export function defineEffect<const ID extends string, State extends Json>(
  definition: EffectDefinition<ID, State>,
): FightEffect {
  const id = definition.id;
  const start = definition.start;
  const react = definition.react;

  invariant(/^[A-Za-z0-9_-]+$/u.test(id), 'Invalid effect ID');

  invariant(
    definition.stats.length > 0 && definition.stats.every((stat) => stat.startsWith(`${id}/`)),
    'Invalid effect stats',
  );

  freezeState(start);

  const effect: Defined = {
    id,
    stats: Object.freeze([...definition.stats]),
    createCopy: () => {
      let state = start;

      return {
        id,
        wake: null,
        isActive: () => state !== start && !isSameState(start, state),
        react: (event, view) => {
          const answer = react(state, event, view);

          if (!answer) {
            return null;
          }

          const next = answer.state;

          freezeState(next);

          return {
            answer,
            applyState: () => {
              state = next;
            },
          };
        },
      };
    },
  };

  return Object.freeze(effect);
}

export function isDefined(effect: FightEffect): effect is Defined {
  return 'createCopy' in effect && typeof effect.createCopy === 'function';
}

function freezeState(value: Json) {
  if (value === null || typeof value !== 'object') {
    return;
  }

  for (const child of Object.values<Json>(value)) {
    freezeState(child);
  }

  Object.freeze(value);
}

function isSameState(left: Json, right: Json): boolean {
  if (left === right) {
    return true;
  }

  if (
    left === null ||
    right === null ||
    typeof left !== 'object' ||
    typeof right !== 'object' ||
    Array.isArray(left) !== Array.isArray(right)
  ) {
    return false;
  }

  const entries = Object.entries<Json>(left);

  const other = new Map(Object.entries<Json>(right));

  return (
    entries.length === other.size &&
    entries.every(([key, value]) => {
      const found = other.get(key);

      return found !== undefined && isSameState(value, found);
    })
  );
}

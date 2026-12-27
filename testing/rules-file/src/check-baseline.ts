import type { Stated } from '@vers/chain';
import type { Rules } from '@vers/rules';
import {
  KEEPS_AVATARS,
  LOWEST_APP_NUMBER,
  PLAY_FORMAT,
  checkPrevious,
  isJson,
} from '@vers/rules/fixtures';

export function checkBaseline(rules: Rules, stored: unknown, before: string, after: string) {
  if (
    !isObject(stored) ||
    typeof stored['playFormat'] !== 'number' ||
    !isObject(stored['results'])
  ) {
    throw new TypeError('Invalid recorded version');
  }

  const previous = stored['results'];
  const lowest = previous['lowestAppNumber'];

  if (
    typeof lowest !== 'number' ||
    lowest > LOWEST_APP_NUMBER ||
    (before !== after && lowest === LOWEST_APP_NUMBER)
  ) {
    throw new Error('Increase the app number when Rules changes');
  }

  if (stored['playFormat'] !== PLAY_FORMAT) {
    if (KEEPS_AVATARS || stored['playFormat'] > PLAY_FORMAT) {
      throw new Error('Cannot wipe saved play');
    }

    return;
  }

  const states = previous['lastStates'];
  const shape = previous['shape'];

  if (!isObject(states) || typeof shape !== 'number' || Object.keys(states).length === 0) {
    throw new TypeError('Invalid last states');
  }

  const lastStates: Record<string, Stated> = {};

  for (const [name, state] of Object.entries(states)) {
    if (
      !isObject(state) ||
      !isJson(state['core']) ||
      !isJson(state['pay']) ||
      !Array.isArray(state['puts'])
    ) {
      throw new TypeError('Invalid last state');
    }

    const puts = state['puts'].map((put: unknown) => {
      if (!isObject(put) || !isJson(put['key']) || !isJson(put['value'])) {
        throw new TypeError('Invalid stored record');
      }

      return { key: put['key'], value: put['value'] };
    });

    lastStates[name] = { core: state['core'], pay: state['pay'], puts };
  }

  checkPrevious(rules, { shape, lastStates });
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

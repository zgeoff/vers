import { expect, test } from 'bun:test';
import { isPlayable } from './is-playable';

test.each([
  [{ kind: 'start-fight', device: 'laptop', place: 0 }, true],
  [{ kind: 'start-fight', device: 'phone', place: 0 }, false],
  [{ kind: 'earn-pay' }, true],
  [{ kind: 'kill-tab', device: 'laptop', afterSaves: 1 }, true],
  [{ kind: 'kill-service', service: 'game', afterSaves: 1 }, true],
  [{ kind: 'kill-service', service: 'features', afterSaves: 1 }, true],
  [{ kind: 'kill-service', service: 'keys', afterSaves: 0 }, false],
  [{ kind: 'kill-service', service: 'replay', afterSaves: 0 }, false],
  [{ kind: 'set-connection', device: 'laptop', to: 'off' }, false],
  [{ kind: 'lose-reply' }, false],
  [{ kind: 'delay-reply' }, false],
  [{ kind: 'lose-delivery-reply', device: 'laptop' }, false],
  [{ kind: 'settle' }, false],
  [{ kind: 'sign-in', device: 'laptop' }, false],
  [{ kind: 'sign-out', device: 'laptop' }, false],
] as const)('it tells whether an offline world can play %j', (step, playable) => {
  expect(isPlayable('offline', step)).toBe(playable);
  expect(isPlayable('online', step)).toBe(true);
});

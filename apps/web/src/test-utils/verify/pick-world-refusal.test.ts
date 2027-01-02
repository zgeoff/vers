import { expect, test } from 'bun:test';
import { pickWorldRefusal } from './pick-world-refusal';

test.each([
  ['nothing runs', false, { ok: false, error: { code: 'not-running', message: 'Start it.' } }],
  ['the same world runs', false, { ok: true, data: { kind: 'offline' } }],
  ['a restart ends the other world', true, { ok: true, data: { kind: 'online' } }],
  [
    'a restart ends a run that is stuck',
    true,
    { ok: false, error: { code: 'timeout', message: 'The run does not answer.' } },
  ],
] as const)('it lets an offline world start when %s', (_, isRestart, answer) => {
  expect(pickWorldRefusal({ world: 'offline', isRestart }, answer)).toBeNull();
});

test('it keeps a running world of the other kind, and says how to end it', () => {
  const answer = { ok: true, data: { kind: 'online' } };

  expect(pickWorldRefusal({ world: 'offline', isRestart: false }, answer)).toBe(
    'The simulator runs an online world. To end it, run `up --restart --world offline`.',
  );
});

test('it refuses a target that has no world, even on a restart', () => {
  const answer = { ok: false, error: { code: 'target-not-allowed', message: 'Not here.' } };

  expect(pickWorldRefusal({ world: 'offline', isRestart: true }, answer)).toBe(
    'Only the simulator takes --world. Run `bun verify use --target simulator` first.',
  );
});

test('it refuses while the run does not answer', () => {
  const answer = { ok: false, error: { code: 'timeout', message: 'The run does not answer.' } };

  expect(pickWorldRefusal({ world: 'offline', isRestart: false }, answer)).toBe(
    'The run does not answer.',
  );
});

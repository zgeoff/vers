import { expect, test } from 'bun:test';
import * as rules from '../../index';
import { buildChains } from './build-chains';
import { checkPrevious } from './check-previous';
import { playChains } from './play-chains';

test('it starts and closes from each previous last state of this format', () => {
  const previous = playChains(rules, buildChains());

  expect(() => {
    checkPrevious(rules, previous);
  }).not.toThrow();
});

test('it refuses a shape change in the same format', () => {
  const previous = playChains(rules, buildChains());

  expect(() => {
    checkPrevious(rules, { ...previous, shape: previous.shape + 1 });
  }).toThrow();
});

test('it rejects a changed node record from a previous file', () => {
  const previous = playChains(rules, buildChains());

  const lastStates = {
    broken: {
      core: { shape: 7, xp: 0, playedMs: 0, openStage: null, runBreak: null },
      pay: null,
      puts: [{ key: { kind: 'node', id: '0_0' }, value: { shape: 1, isCleared: true, starts: 1 } }],
    },
  };

  expect(() => {
    checkPrevious(rules, { ...previous, lastStates });
  }).toThrow('Invalid node record');
});

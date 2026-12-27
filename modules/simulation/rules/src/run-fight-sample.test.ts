import { expect, test } from 'bun:test';
import { buildExampleFight } from '@vers/fight';
import { buildFightSample } from './workshop/index';

test('it samples the same complete fight twice', () => {
  const input = buildExampleFight({
    name: 'sample',
    avatar: [],
    waves: [[{ kind: 'wolf', lines: [] }]],
  }).input;

  const first = buildFightSample(input);

  expect(buildFightSample(input)).toStrictEqual(first);
  expect(first.outcome.end).toBe('won');
});

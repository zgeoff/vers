import { expect, test } from 'bun:test';
import { ORPCError } from '@orpc/client';
import { readProblems } from './read-problems';

test.each([
  ['a plain error', new Error('The page is gone'), ['The page is gone']],
  [
    'broken content',
    new ORPCError('BAD_REQUEST', {
      data: { issues: [{ path: ['drops', 0, 'enemy'], message: 'Name an enemy' }] },
    }),
    ['drops.0.enemy: Name an enemy'],
  ],
  [
    'a failed check',
    new ORPCError('CONTENT_BROKEN', {
      data: {
        failures: [
          { where: null, reason: 'It names no activities' },
          { where: { activity: 'map-fight', pool: 'woods', difficulty: 1 }, reason: 'Too long' },
        ],
      },
    }),
    ['It names no activities', 'map-fight, woods, 1: Too long'],
  ],
  [
    'a refused fight',
    new ORPCError('FIGHT_REFUSED', { data: { reason: 'Enemy life must reach one point.' } }),
    ['Enemy life must reach one point.'],
  ],
  [
    'an unknown draft',
    new ORPCError('DRAFT_UNKNOWN', { message: 'Choose a saved draft.', data: { drafts: [] } }),
    ['Choose a saved draft.'],
  ],
])('it says what is wrong for %s', (_, error, problems) => {
  expect(readProblems(error)).toStrictEqual(problems);
});

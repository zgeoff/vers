import { expect, test } from 'bun:test';
import { planUnrecordedCutoverFinish } from './plan-unrecorded-cutover-finish';

test.each([
  { name: 'this run deploys a newer commit', toHead: 'ancestor' as const },
  { name: 'this run deploys the green commit', toHead: 'same' as const },
])('it finishes a newer green cutover when $name', (row) => {
  const machines = [
    {
      checks: [{ name: 'http', status: 'passing' }],
      gitSHA: 'shaNEW',
      id: 'g1',
      image: 'img-new',
      state: 'started',
    },
    {
      checks: [{ name: 'http', status: 'passing' }],
      gitSHA: 'shaOLD',
      id: 'b1',
      image: 'img-old',
      state: 'started',
    },
  ];

  expect(
    planUnrecordedCutoverFinish(machines, 'shaNEW', {
      toHead: row.toHead,
      toRecorded: 'descendant',
    }),
  ).toStrictEqual({
    kind: 'finish',
    green: ['g1'],
    blue: [{ id: 'b1', image: 'img-old' }],
  });
});

test.each([
  {
    name: 'green is older than the recorded release',
    toHead: 'same' as const,
    toRecorded: 'ancestor' as const,
  },
  {
    name: 'green diverges from the recorded release',
    toHead: 'same' as const,
    toRecorded: 'diverged' as const,
  },
  {
    name: 'the recorded release commit is missing',
    toHead: 'same' as const,
    toRecorded: 'missing' as const,
  },
  {
    name: 'green is newer than this run',
    toHead: 'descendant' as const,
    toRecorded: 'descendant' as const,
  },
  {
    name: 'green diverges from this run',
    toHead: 'diverged' as const,
    toRecorded: 'descendant' as const,
  },
])('it leaves the fleet alone when $name', (row) => {
  const machines = [
    {
      checks: [{ name: 'http', status: 'passing' }],
      gitSHA: 'shaNEW',
      id: 'g1',
      image: 'img-new',
      state: 'started',
    },
    {
      checks: [{ name: 'http', status: 'passing' }],
      gitSHA: 'shaOLD',
      id: 'b1',
      image: 'img-old',
      state: 'started',
    },
  ];

  expect(
    planUnrecordedCutoverFinish(machines, 'shaNEW', {
      toHead: row.toHead,
      toRecorded: row.toRecorded,
    }),
  ).toStrictEqual({ kind: 'none' });
});

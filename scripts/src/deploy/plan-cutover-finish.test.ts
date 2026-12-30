import { expect, test } from 'bun:test';
import { planCutoverFinish } from './plan-cutover-finish';

test('it uncordons green and destroys the blue machines that a failed stop left behind', () => {
  const machines = [
    {
      checks: [{ name: 'http', status: 'passing' }],
      gitSHA: 'shaNEW',
      id: 'g1',
      image: 'img@sha256:new',
      state: 'started',
    },
    {
      checks: [{ name: 'http', status: 'passing' }],
      gitSHA: 'shaNEW',
      id: 'g2',
      image: 'img@sha256:new',
      state: 'started',
    },
    {
      checks: [{ name: 'http', status: 'passing' }],
      gitSHA: 'shaOLD',
      id: 'b1',
      image: 'img@sha256:old',
      state: 'started',
    },
    { checks: [], gitSHA: 'shaOLD', id: 'b2', image: 'img@sha256:old', state: 'stopped' },
  ];

  expect(
    planCutoverFinish({ image: 'img@sha256:new', machines, replacedCount: 2, sha: 'shaNEW' }),
  ).toStrictEqual({
    kind: 'finish',
    green: ['g1', 'g2'],
    blue: [
      { id: 'b1', image: 'img@sha256:old' },
      { id: 'b2', image: 'img@sha256:old' },
    ],
  });
});

test('it finishes the cutover when autostop suspended a green machine', () => {
  const machines = [
    {
      checks: [{ name: 'http', status: 'passing' }],
      gitSHA: 'shaNEW',
      id: 'g1',
      image: 'img@sha256:new',
      state: 'started',
    },
    { checks: [], gitSHA: 'shaNEW', id: 'g2', image: 'img@sha256:new', state: 'suspended' },
    {
      checks: [{ name: 'http', status: 'passing' }],
      gitSHA: 'shaOLD',
      id: 'b1',
      image: 'img@sha256:old',
      state: 'started',
    },
  ];

  expect(
    planCutoverFinish({ image: 'img@sha256:new', machines, replacedCount: 1, sha: 'shaNEW' }),
  ).toStrictEqual({
    kind: 'finish',
    green: ['g1', 'g2'],
    blue: [{ id: 'b1', image: 'img@sha256:old' }],
  });
});

test('it checks no image when flyctl built it', () => {
  const machines = [
    {
      checks: [{ name: 'http', status: 'passing' }],
      gitSHA: 'shaNEW',
      id: 'g1',
      image: 'registry.fly.io/app:deployment-1',
      state: 'started',
    },
    {
      checks: [{ name: 'http', status: 'passing' }],
      gitSHA: 'shaOLD',
      id: 'b1',
      image: 'registry.fly.io/app:deployment-0',
      state: 'started',
    },
  ];

  expect(
    planCutoverFinish({ image: null, machines, replacedCount: 1, sha: 'shaNEW' }),
  ).toStrictEqual({
    kind: 'finish',
    green: ['g1'],
    blue: [{ id: 'b1', image: 'registry.fly.io/app:deployment-0' }],
  });
});

test('it reports the cutover complete when only green machines are left', () => {
  const machines = [
    {
      checks: [{ name: 'http', status: 'passing' }],
      gitSHA: 'shaNEW',
      id: 'g1',
      image: 'img@sha256:new',
      state: 'started',
    },
    { checks: [], gitSHA: 'shaNEW', id: 'g2', image: 'img@sha256:new', state: 'suspended' },
  ];

  expect(
    planCutoverFinish({ image: 'img@sha256:new', machines, replacedCount: 2, sha: 'shaNEW' }),
  ).toStrictEqual({ kind: 'complete' });
});

test.each([
  {
    name: 'no machine runs the green SHA',
    replacedCount: 1,
    machines: [
      {
        checks: [{ name: 'http', status: 'passing' }],
        gitSHA: 'shaOLD',
        id: 'b1',
        image: 'img@sha256:old',
        state: 'started',
      },
    ],
  },
  {
    name: 'a green machine is failing its checks',
    replacedCount: 1,
    machines: [
      {
        checks: [{ name: 'http', status: 'passing' }],
        gitSHA: 'shaNEW',
        id: 'g1',
        image: 'img@sha256:new',
        state: 'started',
      },
      {
        checks: [{ name: 'http', status: 'critical' }],
        gitSHA: 'shaNEW',
        id: 'g2',
        image: 'img@sha256:new',
        state: 'started',
      },
      {
        checks: [{ name: 'http', status: 'passing' }],
        gitSHA: 'shaOLD',
        id: 'b1',
        image: 'img@sha256:old',
        state: 'started',
      },
    ],
  },
  {
    name: 'no green machine is serving',
    replacedCount: 1,
    machines: [
      { checks: [], gitSHA: 'shaNEW', id: 'g1', image: 'img@sha256:new', state: 'suspended' },
      {
        checks: [{ name: 'http', status: 'passing' }],
        gitSHA: 'shaOLD',
        id: 'b1',
        image: 'img@sha256:old',
        state: 'started',
      },
    ],
  },
  {
    name: 'a green machine has no checks',
    replacedCount: 1,
    machines: [
      { checks: [], gitSHA: 'shaNEW', id: 'g1', image: 'img@sha256:new', state: 'started' },
      {
        checks: [{ name: 'http', status: 'passing' }],
        gitSHA: 'shaOLD',
        id: 'b1',
        image: 'img@sha256:old',
        state: 'started',
      },
    ],
  },
  {
    name: 'a green machine is stopped',
    replacedCount: 1,
    machines: [
      {
        checks: [{ name: 'http', status: 'passing' }],
        gitSHA: 'shaNEW',
        id: 'g1',
        image: 'img@sha256:new',
        state: 'started',
      },
      { checks: [], gitSHA: 'shaNEW', id: 'g2', image: 'img@sha256:new', state: 'stopped' },
      {
        checks: [{ name: 'http', status: 'passing' }],
        gitSHA: 'shaOLD',
        id: 'b1',
        image: 'img@sha256:old',
        state: 'started',
      },
    ],
  },
  {
    name: 'fewer green machines exist than the fleet it replaces',
    replacedCount: 2,
    machines: [
      {
        checks: [{ name: 'http', status: 'passing' }],
        gitSHA: 'shaNEW',
        id: 'g1',
        image: 'img@sha256:new',
        state: 'started',
      },
      {
        checks: [{ name: 'http', status: 'passing' }],
        gitSHA: 'shaOLD',
        id: 'b1',
        image: 'img@sha256:old',
        state: 'started',
      },
      {
        checks: [{ name: 'http', status: 'passing' }],
        gitSHA: 'shaOLD',
        id: 'b2',
        image: 'img@sha256:old',
        state: 'started',
      },
    ],
  },
  {
    name: 'the machines on the SHA run another image than the pinned one',
    replacedCount: 1,
    machines: [
      {
        checks: [{ name: 'http', status: 'passing' }],
        gitSHA: 'shaNEW',
        id: 'g1',
        image: 'img@sha256:earlier-build',
        state: 'started',
      },
    ],
  },
])('it leaves the fleet alone when $name', (row) => {
  expect(
    planCutoverFinish({
      image: 'img@sha256:new',
      machines: row.machines,
      replacedCount: row.replacedCount,
      sha: 'shaNEW',
    }),
  ).toStrictEqual({ kind: 'none' });
});

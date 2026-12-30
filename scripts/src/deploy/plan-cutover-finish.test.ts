import { expect, test } from 'bun:test';
import { planCutoverFinish } from './plan-cutover-finish';

test('it uncordons green and destroys the blue machines that a failed stop left behind', () => {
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
      gitSHA: 'shaNEW',
      id: 'g2',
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
    { checks: [], gitSHA: 'shaOLD', id: 'b2', image: 'img-old', state: 'stopped' },
  ];

  expect(planCutoverFinish(machines, 'shaNEW')).toStrictEqual({
    kind: 'finish',
    green: ['g1', 'g2'],
    blue: [
      { id: 'b1', image: 'img-old' },
      { id: 'b2', image: 'img-old' },
    ],
  });
});

test('it finishes the cutover when autostop suspended a green machine', () => {
  const machines = [
    {
      checks: [{ name: 'http', status: 'passing' }],
      gitSHA: 'shaNEW',
      id: 'g1',
      image: 'img-new',
      state: 'started',
    },
    { checks: [], gitSHA: 'shaNEW', id: 'g2', image: 'img-new', state: 'suspended' },
    {
      checks: [{ name: 'http', status: 'passing' }],
      gitSHA: 'shaOLD',
      id: 'b1',
      image: 'img-old',
      state: 'started',
    },
  ];

  expect(planCutoverFinish(machines, 'shaNEW')).toStrictEqual({
    kind: 'finish',
    green: ['g1', 'g2'],
    blue: [{ id: 'b1', image: 'img-old' }],
  });
});

test('it reports the cutover complete when only green machines are left', () => {
  const machines = [
    {
      checks: [{ name: 'http', status: 'passing' }],
      gitSHA: 'shaNEW',
      id: 'g1',
      image: 'img-new',
      state: 'started',
    },
    { checks: [], gitSHA: 'shaNEW', id: 'g2', image: 'img-new', state: 'suspended' },
  ];

  expect(planCutoverFinish(machines, 'shaNEW')).toStrictEqual({ kind: 'complete' });
});

test.each([
  {
    name: 'no machine runs the green SHA',
    machines: [
      {
        checks: [{ name: 'http', status: 'passing' }],
        gitSHA: 'shaOLD',
        id: 'b1',
        image: 'img-old',
        state: 'started',
      },
    ],
  },
  {
    name: 'a green machine is failing its checks',
    machines: [
      {
        checks: [{ name: 'http', status: 'passing' }],
        gitSHA: 'shaNEW',
        id: 'g1',
        image: 'img-new',
        state: 'started',
      },
      {
        checks: [{ name: 'http', status: 'critical' }],
        gitSHA: 'shaNEW',
        id: 'g2',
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
    ],
  },
  {
    name: 'no green machine is serving',
    machines: [
      { checks: [], gitSHA: 'shaNEW', id: 'g1', image: 'img-new', state: 'suspended' },
      {
        checks: [{ name: 'http', status: 'passing' }],
        gitSHA: 'shaOLD',
        id: 'b1',
        image: 'img-old',
        state: 'started',
      },
    ],
  },
  {
    name: 'a green machine has no checks',
    machines: [
      { checks: [], gitSHA: 'shaNEW', id: 'g1', image: 'img-new', state: 'started' },
      {
        checks: [{ name: 'http', status: 'passing' }],
        gitSHA: 'shaOLD',
        id: 'b1',
        image: 'img-old',
        state: 'started',
      },
    ],
  },
  {
    name: 'a green machine is still being created',
    machines: [
      {
        checks: [{ name: 'http', status: 'passing' }],
        gitSHA: 'shaNEW',
        id: 'g1',
        image: 'img-new',
        state: 'started',
      },
      { checks: [], gitSHA: 'shaNEW', id: 'g2', image: 'img-new', state: 'created' },
      {
        checks: [{ name: 'http', status: 'passing' }],
        gitSHA: 'shaOLD',
        id: 'b1',
        image: 'img-old',
        state: 'started',
      },
    ],
  },
  {
    name: 'a green machine is stopped',
    machines: [
      {
        checks: [{ name: 'http', status: 'passing' }],
        gitSHA: 'shaNEW',
        id: 'g1',
        image: 'img-new',
        state: 'started',
      },
      { checks: [], gitSHA: 'shaNEW', id: 'g2', image: 'img-new', state: 'stopped' },
      {
        checks: [{ name: 'http', status: 'passing' }],
        gitSHA: 'shaOLD',
        id: 'b1',
        image: 'img-old',
        state: 'started',
      },
    ],
  },
])('it leaves the fleet alone when $name', (row) => {
  expect(planCutoverFinish(row.machines, 'shaNEW')).toStrictEqual({ kind: 'none' });
});

import { expect, test } from 'bun:test';
import { findUnrecordedGreenSHA } from './find-unrecorded-green-sha';

test('it finds the healthy group that runs a SHA other than the recorded release', () => {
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
    { checks: [], gitSHA: 'shaOLD', id: 'b2', image: 'img-old', state: 'stopped' },
  ];

  expect(findUnrecordedGreenSHA(machines, 'shaOLD')).toBe('shaNEW');
});

test('it finds the green group when autostop suspended one of its machines', () => {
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

  expect(findUnrecordedGreenSHA(machines, 'shaOLD')).toBe('shaNEW');
});

test.each([
  {
    name: 'the fleet runs only the recorded release',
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
    name: 'the other group has a machine failing its checks',
    machines: [
      {
        checks: [{ name: 'http', status: 'passing' }],
        gitSHA: 'shaNEW',
        id: 'g1',
        image: 'img-new',
        state: 'started',
      },
      { checks: [], gitSHA: 'shaNEW', id: 'g2', image: 'img-new', state: 'started' },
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
    name: 'two other groups are healthy',
    machines: [
      {
        checks: [{ name: 'http', status: 'passing' }],
        gitSHA: 'shaA',
        id: 'a1',
        image: 'img-a',
        state: 'started',
      },
      {
        checks: [{ name: 'http', status: 'passing' }],
        gitSHA: 'shaB',
        id: 'c1',
        image: 'img-b',
        state: 'started',
      },
    ],
  },
  {
    name: 'the other machines report no SHA',
    machines: [
      {
        checks: [{ name: 'http', status: 'passing' }],
        gitSHA: null,
        id: 'n1',
        image: 'img-n',
        state: 'started',
      },
    ],
  },
])('it finds nothing when $name', (row) => {
  expect(findUnrecordedGreenSHA(row.machines, 'shaOLD')).toBeNull();
});

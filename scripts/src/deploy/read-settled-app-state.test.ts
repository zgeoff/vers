import { expect, test } from 'bun:test';
import { readSettledAppState } from './read-settled-app-state';

test.each([
  { statuses: ['warning', 'warning', 'passing'], status: 'passing', reads: 3 },
  { statuses: ['critical'], status: 'critical', reads: 1 },
  { statuses: ['warning'], status: 'warning', reads: 12 },
])('it returns a $status check after $reads reads of $statuses', async (row) => {
  const readApps: Array<string> = [];

  const readState = (app: string) => {
    const status = row.statuses[Math.min(readApps.length, row.statuses.length - 1)] ?? 'passing';

    readApps.push(app);

    return Promise.resolve({
      deployedSHA: 'abc',
      machines: [
        {
          id: 'm1',
          state: 'started',
          gitSHA: 'abc',
          image: 'registry.fly.io/app:abc',
          checks: [{ name: 'servicecheck-00-http-3000', status }],
        },
      ],
      scheduledMachines: [{ id: 's1', name: 'sweep', image: 'registry.fly.io/app:abc' }],
      serviceImage: 'registry.fly.io/app:abc',
    });
  };

  const state = await readSettledAppState('vers-service-accounts', readState, { delayMs: 0 });

  expect({ state, reads: readApps.length }).toStrictEqual({
    state: {
      deployedSHA: 'abc',
      machines: [
        {
          id: 'm1',
          state: 'started',
          gitSHA: 'abc',
          image: 'registry.fly.io/app:abc',
          checks: [{ name: 'servicecheck-00-http-3000', status: row.status }],
        },
      ],
      scheduledMachines: [{ id: 's1', name: 'sweep', image: 'registry.fly.io/app:abc' }],
      serviceImage: 'registry.fly.io/app:abc',
    },
    reads: row.reads,
  });
});

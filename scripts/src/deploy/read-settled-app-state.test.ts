import { expect, test } from 'bun:test';
import { readSettledAppState } from './read-settled-app-state';
import type { AppState } from './types';

function setupTest(statuses: ReadonlyArray<string>) {
  const readApps: Array<string> = [];

  const readState = (app: string): Promise<AppState> => {
    const status = statuses[Math.min(readApps.length, statuses.length - 1)] ?? 'passing';

    readApps.push(app);

    return Promise.resolve({
      deployedSHA: 'abc',
      machines: [
        {
          id: 'm1',
          state: 'started',
          gitSHA: 'abc',
          image: null,
          checks: [{ name: 'servicecheck-00-http-3000', status }],
        },
      ],
      scheduledMachines: [],
      serviceImage: null,
    });
  };

  return { readApps, readState };
}

test('it re-reads a machine that has just booted until its check passes', async () => {
  const ctx = setupTest(['warning', 'warning', 'passing']);

  const state = await readSettledAppState('app', { readState: ctx.readState, delayMs: 0 });

  expect({ checks: state.machines[0]?.checks, reads: ctx.readApps.length }).toStrictEqual({
    checks: [{ name: 'servicecheck-00-http-3000', status: 'passing' }],
    reads: 3,
  });
});

test('it returns a critical check after one read', async () => {
  const ctx = setupTest(['critical']);

  const state = await readSettledAppState('app', { readState: ctx.readState, delayMs: 0 });

  expect({
    status: state.machines[0]?.checks?.[0]?.status,
    reads: ctx.readApps.length,
  }).toStrictEqual({ status: 'critical', reads: 1 });
});

test('it returns a check that stays pending after twelve reads', async () => {
  const ctx = setupTest(['warning']);

  const state = await readSettledAppState('app', { readState: ctx.readState, delayMs: 0 });

  expect({
    status: state.machines[0]?.checks?.[0]?.status,
    reads: ctx.readApps.length,
  }).toStrictEqual({ status: 'warning', reads: 12 });
});

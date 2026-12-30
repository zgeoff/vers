import { expect, test } from 'bun:test';
import { hasPendingHealthCheck } from './has-pending-health-check';

test.each([
  { state: 'started', status: 'warning', pending: true },
  { state: 'started', status: 'passing', pending: false },
  { state: 'started', status: 'critical', pending: false },
  { state: 'stopped', status: 'warning', pending: false },
])('it reports a $state machine with a $status check as pending: $pending', (row) => {
  const appState = {
    deployedSHA: 'abc',
    machines: [
      {
        id: 'm1',
        state: row.state,
        gitSHA: 'abc',
        image: null,
        checks: [{ name: 'servicecheck-00-http-3000', status: row.status }],
      },
    ],
    scheduledMachines: [],
    serviceImage: null,
  };

  expect(hasPendingHealthCheck(appState)).toBe(row.pending);
});

import { expect, test } from 'bun:test';
import { isServing } from './wait-for-first-app';

test.each([
  { title: 'healthy on this commit', state: 'started', check: 'passing', relation: 'same' },
  { title: 'healthy on a newer one', state: 'started', check: 'passing', relation: 'descendant' },
] as const)('it lets the next app ship when the first is $title', (row) => {
  const machine = {
    gitSHA: 'abc123',
    id: 'm1',
    image: 'ghcr.io/acme/game:abc123',
    state: row.state,
    checks: [{ name: 'health', status: row.check }],
  };

  const state = {
    deployedSHA: 'abc123',
    machines: [machine],
    scheduledMachines: [],
    serviceImage: null,
  };

  expect(isServing(state, row.relation)).toBeTrue();
});

test.each([
  { title: 'stopped', state: 'stopped', check: 'passing', relation: 'same' },
  { title: 'failing its health check', state: 'started', check: 'critical', relation: 'same' },
  { title: 'on an older commit', state: 'started', check: 'passing', relation: 'ancestor' },
] as const)('it holds the next app back while the first is $title', (row) => {
  const machine = {
    gitSHA: 'abc123',
    id: 'm1',
    image: 'ghcr.io/acme/game:abc123',
    state: row.state,
    checks: [{ name: 'health', status: row.check }],
  };

  const state = {
    deployedSHA: 'abc123',
    machines: [machine],
    scheduledMachines: [],
    serviceImage: null,
  };

  expect(isServing(state, row.relation)).toBeFalse();
});

test('it holds the next app back until the first has a health check to read', () => {
  const machine = { gitSHA: 'abc123', id: 'm1', image: null, state: 'started', checks: [] };

  const state = {
    deployedSHA: 'abc123',
    machines: [machine],
    scheduledMachines: [],
    serviceImage: null,
  };

  expect(isServing(state, 'same')).toBeFalse();
});

test('it holds the next app back while the first has no machine', () => {
  const state = { deployedSHA: null, machines: [], scheduledMachines: [], serviceImage: null };

  expect(isServing(state, 'missing')).toBeFalse();
});

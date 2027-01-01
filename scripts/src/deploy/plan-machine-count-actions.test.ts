import { expect, test } from 'bun:test';
import { planMachineCountActions } from './plan-machine-count-actions';

test('it stops then destroys the less healthy machine of an app that runs two', () => {
  const image = 'registry.fly.io/x:tag1';

  const state = {
    deployedSHA: 'abc123',
    machines: [
      {
        checks: [{ name: 'http', status: 'warning' }],
        gitSHA: 'abc123',
        id: 'm1',
        image,
        state: 'started',
      },
      {
        checks: [{ name: 'http', status: 'passing' }],
        gitSHA: 'abc123',
        id: 'm2',
        image,
        state: 'started',
      },
    ],
    scheduledMachines: [],
    serviceImage: image,
  };

  expect(planMachineCountActions(state)).toStrictEqual([
    { kind: 'stop', machineID: 'm1' },
    { kind: 'destroy', machineID: 'm1' },
  ]);
});

test('it keeps a machine that passes its check over one that has reported none', () => {
  const image = 'registry.fly.io/x:tag1';

  const state = {
    deployedSHA: 'abc123',
    machines: [
      { checks: [], gitSHA: 'abc123', id: 'm1', image, state: 'started' },
      {
        checks: [{ name: 'http', status: 'passing' }],
        gitSHA: 'abc123',
        id: 'm2',
        image,
        state: 'started',
      },
    ],
    scheduledMachines: [],
    serviceImage: image,
  };

  expect(planMachineCountActions(state)).toStrictEqual([
    { kind: 'stop', machineID: 'm1' },
    { kind: 'destroy', machineID: 'm1' },
  ]);
});

test('it starts the only machine when a deploy left it suspended', () => {
  const state = {
    deployedSHA: 'abc123',
    machines: [{ gitSHA: 'abc123', id: 'm1', image: 'registry.fly.io/x:tag1', state: 'suspended' }],
    scheduledMachines: [],
    serviceImage: 'registry.fly.io/x:tag1',
  };

  expect(planMachineCountActions(state)).toStrictEqual([{ kind: 'start', machineID: 'm1' }]);
});

test('it keeps the started machine beside a stopped one', () => {
  const image = 'registry.fly.io/x:tag1';

  const state = {
    deployedSHA: 'abc123',
    machines: [
      { gitSHA: 'abc123', id: 'm1', image, state: 'stopped' },
      { gitSHA: 'abc123', id: 'm2', image, state: 'started' },
    ],
    scheduledMachines: [],
    serviceImage: image,
  };

  expect(planMachineCountActions(state)).toStrictEqual([{ kind: 'destroy', machineID: 'm1' }]);
});

test('it waits for an extra machine that is still stopping before it destroys it', () => {
  const image = 'registry.fly.io/x:tag1';

  const state = {
    deployedSHA: 'abc123',
    machines: [
      { gitSHA: 'abc123', id: 'm1', image, state: 'stopping' },
      { gitSHA: 'abc123', id: 'm2', image, state: 'started' },
    ],
    scheduledMachines: [],
    serviceImage: image,
  };

  expect(planMachineCountActions(state)).toStrictEqual([
    { kind: 'stop', machineID: 'm1' },
    { kind: 'destroy', machineID: 'm1' },
  ]);
});

test('it leaves one started machine alone', () => {
  const state = {
    deployedSHA: 'abc123',
    machines: [{ gitSHA: 'abc123', id: 'm1', image: 'registry.fly.io/x:tag1', state: 'started' }],
    scheduledMachines: [],
    serviceImage: 'registry.fly.io/x:tag1',
  };

  expect(planMachineCountActions(state)).toBeEmpty();
});

test('it leaves machines on different releases to the rollout', () => {
  const state = {
    deployedSHA: null,
    machines: [
      { gitSHA: 'old', id: 'm1', image: 'registry.fly.io/x:old', state: 'started' },
      { gitSHA: 'new', id: 'm2', image: 'registry.fly.io/x:new', state: 'started' },
    ],
    scheduledMachines: [],
    serviceImage: null,
  };

  expect(planMachineCountActions(state)).toBeEmpty();
});

import { expect, test } from 'bun:test';
import { planAlwaysOnActions } from './plan-always-on-actions';
import type { DeployTarget } from './types';

test('it stops then destroys the less healthy machine of an app that runs two', () => {
  const target: DeployTarget = {
    alwaysOn: true,
    app: 'vers-service-activity',
    configDir: 'services/activity',
    exposure: 'flycast',
    trigger: { kind: 'turbo-affected', pkg: '@vers/service-activity' },
  };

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

  expect(planAlwaysOnActions(target, state)).toStrictEqual([
    { kind: 'stop', machineID: 'm1' },
    { kind: 'destroy', machineID: 'm1' },
  ]);
});

test('it keeps a machine that passes its check over one that has reported none', () => {
  const target: DeployTarget = {
    alwaysOn: true,
    app: 'vers-service-activity',
    configDir: 'services/activity',
    exposure: 'flycast',
    trigger: { kind: 'turbo-affected', pkg: '@vers/service-activity' },
  };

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

  expect(planAlwaysOnActions(target, state)).toStrictEqual([
    { kind: 'stop', machineID: 'm1' },
    { kind: 'destroy', machineID: 'm1' },
  ]);
});

test('it starts the only machine when a deploy left it suspended', () => {
  const target: DeployTarget = {
    alwaysOn: true,
    app: 'vers-umami',
    configDir: 'apps/umami',
    exposure: 'public',
    trigger: { globs: ['apps/umami/**'], kind: 'paths' },
  };

  const state = {
    deployedSHA: 'abc123',
    machines: [{ gitSHA: 'abc123', id: 'm1', image: 'registry.fly.io/x:tag1', state: 'suspended' }],
    scheduledMachines: [],
    serviceImage: 'registry.fly.io/x:tag1',
  };

  expect(planAlwaysOnActions(target, state)).toStrictEqual([{ kind: 'start', machineID: 'm1' }]);
});

test('it keeps the started machine beside a stopped one', () => {
  const target: DeployTarget = {
    alwaysOn: true,
    app: 'vers-umami',
    configDir: 'apps/umami',
    exposure: 'public',
    trigger: { globs: ['apps/umami/**'], kind: 'paths' },
  };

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

  expect(planAlwaysOnActions(target, state)).toStrictEqual([{ kind: 'destroy', machineID: 'm1' }]);
});

test('it waits for an extra machine that is still stopping before it destroys it', () => {
  const target: DeployTarget = {
    alwaysOn: true,
    app: 'vers-umami',
    configDir: 'apps/umami',
    exposure: 'public',
    trigger: { globs: ['apps/umami/**'], kind: 'paths' },
  };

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

  expect(planAlwaysOnActions(target, state)).toStrictEqual([
    { kind: 'stop', machineID: 'm1' },
    { kind: 'destroy', machineID: 'm1' },
  ]);
});

test('it leaves one started machine alone', () => {
  const target: DeployTarget = {
    alwaysOn: true,
    app: 'vers-app-web',
    configDir: 'apps/web',
    exposure: 'public',
    trigger: { kind: 'turbo-affected', pkg: '@vers/web' },
  };

  const state = {
    deployedSHA: 'abc123',
    machines: [{ gitSHA: 'abc123', id: 'm1', image: 'registry.fly.io/x:tag1', state: 'started' }],
    scheduledMachines: [],
    serviceImage: 'registry.fly.io/x:tag1',
  };

  expect(planAlwaysOnActions(target, state)).toBeEmpty();
});

test('it leaves machines on different releases to the rollout', () => {
  const target: DeployTarget = {
    alwaysOn: true,
    app: 'vers-app-web',
    configDir: 'apps/web',
    exposure: 'public',
    trigger: { kind: 'turbo-affected', pkg: '@vers/web' },
  };

  const state = {
    deployedSHA: null,
    machines: [
      { gitSHA: 'old', id: 'm1', image: 'registry.fly.io/x:old', state: 'started' },
      { gitSHA: 'new', id: 'm2', image: 'registry.fly.io/x:new', state: 'started' },
    ],
    scheduledMachines: [],
    serviceImage: null,
  };

  expect(planAlwaysOnActions(target, state)).toBeEmpty();
});

test('it leaves the machines of an app that is not always on', () => {
  const target: DeployTarget = {
    app: 'vers-service-accounts',
    configDir: 'services/accounts',
    exposure: 'flycast',
    trigger: { kind: 'turbo-affected', pkg: '@vers/accounts' },
  };

  const image = 'registry.fly.io/x:tag1';

  const state = {
    deployedSHA: 'abc123',
    machines: [
      { gitSHA: 'abc123', id: 'm1', image, state: 'suspended' },
      { gitSHA: 'abc123', id: 'm2', image, state: 'started' },
    ],
    scheduledMachines: [],
    serviceImage: image,
  };

  expect(planAlwaysOnActions(target, state)).toBeEmpty();
});

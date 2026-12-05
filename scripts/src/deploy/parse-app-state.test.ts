import { expect, test } from 'bun:test';
import { parseAppState } from './parse-app-state';

test('it reads the deployed SHA and image the whole fleet agrees on', () => {
  const json = [
    {
      config: { env: { GIT_SHA: 'abc123' }, image: 'registry.fly.io/x:tag1' },
      id: 'm1',
      name: 'm1',
      state: 'started',
    },
    {
      config: { env: { GIT_SHA: 'abc123' }, image: 'registry.fly.io/x:tag1' },
      id: 'm2',
      name: 'm2',
      state: 'suspended',
    },
  ];

  expect(parseAppState(json)).toStrictEqual({
    deployedSHA: 'abc123',
    machines: [
      {
        checks: [],
        gitSHA: 'abc123',
        id: 'm1',
        image: 'registry.fly.io/x:tag1',
        state: 'started',
      },
      {
        checks: [],
        gitSHA: 'abc123',
        id: 'm2',
        image: 'registry.fly.io/x:tag1',
        state: 'suspended',
      },
    ],
    scheduledMachines: [],
    serviceImage: 'registry.fly.io/x:tag1',
  });
});

test('it carries each machine health check through as name and status', () => {
  const json = [
    {
      checks: [
        { name: 'servicecheck-00-http-3000', output: 'ok', status: 'passing' },
        { name: 'servicecheck-01-tcp-3000', output: '', status: 'warning' },
      ],
      config: { env: { GIT_SHA: 'abc123' } },
      id: 'm1',
      name: 'm1',
      state: 'started',
    },
  ];

  expect(parseAppState(json).machines).toStrictEqual([
    {
      checks: [
        { name: 'servicecheck-00-http-3000', status: 'passing' },
        { name: 'servicecheck-01-tcp-3000', status: 'warning' },
      ],
      gitSHA: 'abc123',
      id: 'm1',
      image: null,
      state: 'started',
    },
  ]);
});

test('it treats a fleet with mixed SHAs as having no deployed SHA', () => {
  const json = [
    { config: { env: { GIT_SHA: 'abc123' } }, id: 'm1', name: 'm1', state: 'started' },
    { config: { env: { GIT_SHA: 'def456' } }, id: 'm2', name: 'm2', state: 'started' },
  ];

  expect(parseAppState(json).deployedSHA).toBeNull();
});

test('it treats machines without a stamped SHA as having no deployed SHA', () => {
  const json = [{ config: { env: {} }, id: 'm1', name: 'm1', state: 'started' }];

  expect(parseAppState(json).deployedSHA).toBeNull();
});

test('it treats a fleet with mixed images as having no service image', () => {
  const json = [
    { config: { image: 'registry.fly.io/x:tag1' }, id: 'm1', name: 'm1', state: 'started' },
    { config: { image: 'registry.fly.io/x:tag2' }, id: 'm2', name: 'm2', state: 'started' },
  ];

  expect(parseAppState(json).serviceImage).toBeNull();
});

test('it carries each machine own image through even when the fleet as a whole disagrees', () => {
  const json = [
    { config: { image: 'registry.fly.io/x:tag1' }, id: 'm1', name: 'm1', state: 'started' },
    { config: { image: 'registry.fly.io/x:tag2' }, id: 'm2', name: 'm2', state: 'started' },
  ];

  expect(parseAppState(json).machines).toStrictEqual([
    { checks: [], gitSHA: null, id: 'm1', image: 'registry.fly.io/x:tag1', state: 'started' },
    { checks: [], gitSHA: null, id: 'm2', image: 'registry.fly.io/x:tag2', state: 'started' },
  ]);
});

test('it ignores machines outside the app process group', () => {
  const json = [
    { config: { env: { GIT_SHA: 'abc123' } }, id: 'm1', name: 'm1', state: 'started' },
    {
      config: { env: { GIT_SHA: 'def456' }, metadata: { fly_process_group: 'release_command' } },
      id: 'm2',
      name: 'm2',
      state: 'destroyed',
    },
  ];

  expect(parseAppState(json)).toStrictEqual({
    deployedSHA: 'abc123',
    machines: [{ checks: [], gitSHA: 'abc123', id: 'm1', image: null, state: 'started' }],
    scheduledMachines: [],
    serviceImage: null,
  });
});

test('it separates a scheduled machine from the app process group by its schedule, not its metadata', () => {
  const json = [
    {
      config: { env: { GIT_SHA: 'abc123' }, image: 'registry.fly.io/x:tag1' },
      id: 'm1',
      name: 'm1',
      state: 'started',
    },
    {
      config: { image: 'registry.fly.io/x:old', schedule: 'hourly' },
      id: 'm2',
      name: 'sweeper',
      state: 'stopped',
    },
  ];

  expect(parseAppState(json)).toStrictEqual({
    deployedSHA: 'abc123',
    machines: [
      {
        checks: [],
        gitSHA: 'abc123',
        id: 'm1',
        image: 'registry.fly.io/x:tag1',
        state: 'started',
      },
    ],
    scheduledMachines: [{ id: 'm2', image: 'registry.fly.io/x:old', name: 'sweeper' }],
    serviceImage: 'registry.fly.io/x:tag1',
  });
});

test('it names a scheduled machine by the declared name in its metadata over its Fly name', () => {
  const json = [
    {
      config: {
        image: 'registry.fly.io/x:tag2',
        metadata: { vers_scheduled_machine: 'sweeper' },
        schedule: 'hourly',
      },
      id: 'm3',
      name: 'sweeper-9c1e4b7',
      state: 'stopped',
    },
  ];

  expect(parseAppState(json).scheduledMachines).toStrictEqual([
    { id: 'm3', image: 'registry.fly.io/x:tag2', name: 'sweeper' },
  ]);
});

test('it reads images with the resolved digest stripped', () => {
  const json = [
    {
      config: { env: { GIT_SHA: 'abc123' }, image: 'registry.fly.io/x:tag1' },
      id: 'm1',
      name: 'm1',
      state: 'started',
    },
    {
      config: {
        image: 'registry.fly.io/x:tag1@sha256:753a468f590de55c28f75131897f9242',
        schedule: 'hourly',
      },
      id: 'm2',
      name: 'sweeper',
      state: 'stopped',
    },
  ];

  expect(parseAppState(json)).toStrictEqual({
    deployedSHA: 'abc123',
    machines: [
      {
        checks: [],
        gitSHA: 'abc123',
        id: 'm1',
        image: 'registry.fly.io/x:tag1',
        state: 'started',
      },
    ],
    scheduledMachines: [{ id: 'm2', image: 'registry.fly.io/x:tag1', name: 'sweeper' }],
    serviceImage: 'registry.fly.io/x:tag1',
  });
});

test('it keeps the digest of an image pinned by digest alone', () => {
  const image = `ghcr.io/example/x@sha256:${'1'.repeat(64)}`;

  const json = [
    { config: { image }, id: 'm1', name: 'm1', state: 'started' },
    { config: { image, schedule: 'hourly' }, id: 'm2', name: 'sweeper', state: 'stopped' },
  ];

  expect(parseAppState(json)).toMatchObject({
    scheduledMachines: [{ id: 'm2', image, name: 'sweeper' }],
    serviceImage: image,
  });
});

test('it parses an empty fleet', () => {
  expect(parseAppState([])).toStrictEqual({
    deployedSHA: null,
    machines: [],
    scheduledMachines: [],
    serviceImage: null,
  });
});

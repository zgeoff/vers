import { expect, test } from 'bun:test';
import { pickLatestRelease } from './pick-latest-release';

test('it picks the newest complete release that a machine runs', () => {
  const releases = [
    { Status: 'complete', Version: 9 },
    { Status: 'complete', Version: 10 },
    { Status: 'complete', Version: 11 },
  ];

  const machines = [
    {
      config: {
        env: { GIT_SHA: 'c0ffee1' },
        metadata: { fly_process_group: 'app', fly_release_version: '9' },
      },
      image_ref: { registry: 'ghcr.io', repository: 'acme/game', digest: 'sha256:7a1c3e5b' },
    },
    {
      config: {
        env: { GIT_SHA: 'beadfee' },
        metadata: { fly_process_group: 'app', fly_release_version: '10' },
      },
      image_ref: { registry: 'ghcr.io', repository: 'acme/game', digest: 'sha256:3f9c2a7e' },
    },
  ];

  expect(pickLatestRelease(releases, machines)).toStrictEqual({
    gitSHA: 'beadfee',
    image: 'ghcr.io/acme/game@sha256:3f9c2a7e',
  });
});

test.each(['failed', 'running', 'interrupted'])(
  'it passes over a %s release whose machine is still there',
  (status) => {
    const releases = [
      { Status: status, Version: 13 },
      { Status: 'complete', Version: 12 },
    ];

    const machines = [
      {
        config: {
          env: { GIT_SHA: 'c0ffee1' },
          metadata: { fly_process_group: 'app', fly_release_version: '13' },
        },
        image_ref: { registry: 'ghcr.io', repository: 'acme/game', digest: 'sha256:7a1c3e5b' },
      },
      {
        config: {
          env: { GIT_SHA: 'beadfee' },
          metadata: { fly_process_group: 'app', fly_release_version: '12' },
        },
        image_ref: { registry: 'ghcr.io', repository: 'acme/game', digest: 'sha256:3f9c2a7e' },
      },
    ];

    expect(pickLatestRelease(releases, machines)).toStrictEqual({
      gitSHA: 'beadfee',
      image: 'ghcr.io/acme/game@sha256:3f9c2a7e',
    });
  },
);

test('it tells two releases of one image apart by their version', () => {
  const releases = [
    { Status: 'failed', Version: 8 },
    { Status: 'complete', Version: 7 },
  ];

  const machines = [
    {
      config: { env: { GIT_SHA: 'c0ffee1' }, metadata: { fly_release_version: '8' } },
      image_ref: { registry: 'ghcr.io', repository: 'acme/analytics', digest: 'sha256:8edfe4be' },
    },
    {
      config: { env: { GIT_SHA: 'beadfee' }, metadata: { fly_release_version: '7' } },
      image_ref: { registry: 'ghcr.io', repository: 'acme/analytics', digest: 'sha256:8edfe4be' },
    },
  ];

  expect(pickLatestRelease(releases, machines)).toStrictEqual({
    gitSHA: 'beadfee',
    image: 'ghcr.io/acme/analytics@sha256:8edfe4be',
  });
});

test('it names an image that was deployed by its tag by the digest that ran', () => {
  const machines = [
    {
      config: {
        env: { GIT_SHA: 'beadfee' },
        image: 'ghcr.io/acme/analytics:3.2.0',
        metadata: { fly_release_version: '7' },
      },
      image_ref: {
        registry: 'ghcr.io',
        repository: 'acme/analytics',
        tag: '3.2.0',
        digest: 'sha256:8edfe4be',
      },
    },
  ];

  expect(pickLatestRelease([{ Status: 'complete', Version: 7 }], machines)).toStrictEqual({
    gitSHA: 'beadfee',
    image: 'ghcr.io/acme/analytics@sha256:8edfe4be',
  });
});

test('it reads the release from the machine that holds its commit', () => {
  const machines = [
    { config: { metadata: { fly_release_version: '12' } } },
    {
      config: { env: { GIT_SHA: 'beadfee' }, metadata: { fly_release_version: '12' } },
      image_ref: { registry: 'ghcr.io', repository: 'acme/game', digest: 'sha256:3f9c2a7e' },
    },
  ];

  expect(pickLatestRelease([{ Status: 'complete', Version: 12 }], machines)).toStrictEqual({
    gitSHA: 'beadfee',
    image: 'ghcr.io/acme/game@sha256:3f9c2a7e',
  });
});

test('it passes over a machine whose image has no digest', () => {
  const config = { env: { GIT_SHA: 'beadfee' }, metadata: { fly_release_version: '12' } };

  const machines = [
    { config, image_ref: { registry: 'ghcr.io', repository: 'acme/game', tag: 'stable' } },
    {
      config,
      image_ref: { registry: 'ghcr.io', repository: 'acme/game', digest: 'sha256:3f9c2a7e' },
    },
  ];

  expect(pickLatestRelease([{ Status: 'complete', Version: 12 }], machines)).toStrictEqual({
    gitSHA: 'beadfee',
    image: 'ghcr.io/acme/game@sha256:3f9c2a7e',
  });
});

test.each([
  { title: 'an app with no machine', machines: [] },
  {
    title: 'a scheduled machine',
    machines: [
      {
        config: {
          env: { GIT_SHA: 'beadfee' },
          metadata: { fly_release_version: '12' },
          schedule: 'hourly',
        },
        image_ref: { registry: 'ghcr.io', repository: 'acme/game', digest: 'sha256:3f9c2a7e' },
      },
    ],
  },
  {
    title: 'a machine with no commit',
    machines: [
      {
        config: { metadata: { fly_release_version: '12' } },
        image_ref: { registry: 'ghcr.io', repository: 'acme/game', digest: 'sha256:3f9c2a7e' },
      },
    ],
  },
])('it finds no release to go back to in $title', (row) => {
  expect(pickLatestRelease([{ Status: 'complete', Version: 12 }], row.machines)).toBeNull();
});

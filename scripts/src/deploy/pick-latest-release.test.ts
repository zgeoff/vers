import { expect, test } from 'bun:test';
import { pickLatestRelease } from './pick-latest-release';

test('it picks the newest complete release that a machine runs', () => {
  const releases = [
    { Status: 'complete', Version: 11 },
    { Status: 'complete', Version: 12 },
  ];

  const machines = [
    {
      config: {
        env: { GIT_SHA: 'beadfee' },
        image: 'ghcr.io/acme/game@sha256:3f9c2a7e',
        metadata: { fly_process_group: 'app', fly_release_version: '12' },
      },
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
          image: 'ghcr.io/acme/game@sha256:7a1c3e5b',
          metadata: { fly_process_group: 'app', fly_release_version: '13' },
        },
      },
      {
        config: {
          env: { GIT_SHA: 'beadfee' },
          image: 'ghcr.io/acme/game@sha256:3f9c2a7e',
          metadata: { fly_process_group: 'app', fly_release_version: '12' },
        },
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
      config: {
        env: { GIT_SHA: 'c0ffee1' },
        image: 'ghcr.io/acme/analytics:3.2.0@sha256:8edfe4be',
        metadata: { fly_release_version: '8' },
      },
    },
    {
      config: {
        env: { GIT_SHA: 'beadfee' },
        image: 'ghcr.io/acme/analytics:3.2.0@sha256:8edfe4be',
        metadata: { fly_release_version: '7' },
      },
    },
  ];

  expect(pickLatestRelease(releases, machines)).toStrictEqual({
    gitSHA: 'beadfee',
    image: 'ghcr.io/acme/analytics:3.2.0@sha256:8edfe4be',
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
          image: 'ghcr.io/acme/game@sha256:3f9c2a7e',
          metadata: { fly_release_version: '12' },
          schedule: 'hourly',
        },
      },
    ],
  },
  {
    title: 'a machine with no commit',
    machines: [
      {
        config: {
          image: 'ghcr.io/acme/game@sha256:3f9c2a7e',
          metadata: { fly_release_version: '12' },
        },
      },
    ],
  },
])('it finds no release to go back to in $title', (row) => {
  expect(pickLatestRelease([{ Status: 'complete', Version: 12 }], row.machines)).toBeNull();
});

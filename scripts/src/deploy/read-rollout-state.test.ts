import { expect, test } from 'bun:test';
import { updateEnv } from '@zgeoff/testing';
import { createStubBin } from '@zgeoff/testing/bin';
import { createTempDir } from '@zgeoff/testing/fs';
import { readRolloutState } from './read-rollout-state';

test('it reads the fleet and its release from Fly with no database to reach', async () => {
  const stubDirectory = createTempDir('stubs').path;

  updateEnv('DATABASE_URL', undefined);
  updateEnv('PATH', `${stubDirectory}:${process.env['PATH'] ?? ''}`);

  const releases = JSON.stringify([
    {
      ID: 'rel_12',
      Status: 'complete',
      Version: 12,
      ImageRef: 'ghcr.io/acme/game@sha256:3f9c2a7e',
    },
  ]);

  const machines = JSON.stringify([
    {
      id: '9e1a4c7b2d5f80',
      name: 'quiet-river-1204',
      state: 'started',
      config: {
        env: { GIT_SHA: 'beadfee' },
        image: 'ghcr.io/acme/game@sha256:3f9c2a7e',
        metadata: { fly_process_group: 'app', fly_release_version: '12' },
      },
      image_ref: { registry: 'ghcr.io', repository: 'acme/game', digest: 'sha256:3f9c2a7e' },
    },
  ]);

  createStubBin(stubDirectory, 'flyctl', {
    script: `#!/bin/sh\ncase "$*" in\n'releases --app game --json') echo '${releases}' ;;\n'machines list --app game --json') echo '${machines}' ;;\n*) exit 1 ;;\nesac\n`,
  });

  const state = await readRolloutState('game');

  expect(state).toStrictEqual({
    fleet: {
      deployedSHA: 'beadfee',
      machines: [
        {
          checks: [],
          gitSHA: 'beadfee',
          id: '9e1a4c7b2d5f80',
          image: 'ghcr.io/acme/game@sha256:3f9c2a7e',
          state: 'started',
        },
      ],
      scheduledMachines: [],
      serviceImage: 'ghcr.io/acme/game@sha256:3f9c2a7e',
    },
    previous: { gitSHA: 'beadfee', image: 'ghcr.io/acme/game@sha256:3f9c2a7e' },
  });
});

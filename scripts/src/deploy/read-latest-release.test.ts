import { expect, test } from 'bun:test';
import { updateEnv } from '@zgeoff/testing';
import { createStubBin } from '@zgeoff/testing/bin';
import { createTempDir } from '@zgeoff/testing/fs';
import { readLatestRelease } from './read-latest-release';

test('it reads the release from Fly with no database to reach', async () => {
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
      state: 'started',
      config: {
        env: { GIT_SHA: 'beadfee' },
        image: 'ghcr.io/acme/game@sha256:3f9c2a7e',
        metadata: { fly_process_group: 'app', fly_release_version: '12' },
      },
    },
  ]);

  createStubBin(stubDirectory, 'flyctl', {
    script: `#!/bin/sh\ncase "$*" in\n'releases --app game --json') echo '${releases}' ;;\n'machines list --app game --json') echo '${machines}' ;;\n*) exit 1 ;;\nesac\n`,
  });

  const release = await readLatestRelease('game');

  expect(release).toStrictEqual({
    gitSHA: 'beadfee',
    image: 'ghcr.io/acme/game@sha256:3f9c2a7e',
  });
});

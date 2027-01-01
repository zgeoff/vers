import { expect, test } from 'bun:test';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { updateEnv } from '@zgeoff/testing';
import { createStubBin } from '@zgeoff/testing/bin';
import { createTempDir } from '@zgeoff/testing/fs';
import { readEngineFleet } from './read-engine-fleet';

function setupTest() {
  const stubDirectory = createTempDir('stubs').path;
  const currentPath = join(stubDirectory, 'current.json');
  const nextPath = join(stubDirectory, 'next.json');

  updateEnv('PATH', `${stubDirectory}:${process.env['PATH'] ?? ''}`);

  // each listing shows the fleet as it is, then the next release replaces it
  createStubBin(stubDirectory, 'flyctl', {
    script: `#!/bin/sh\ncat "${currentPath}"\ncp "${nextPath}" "${currentPath}"\n`,
  });

  return {
    listMachines: (current: ReadonlyArray<unknown>, next: ReadonlyArray<unknown>) => {
      writeFileSync(currentPath, JSON.stringify(current));
      writeFileSync(nextPath, JSON.stringify(next));
    },
  };
}

test('it reads the commit and the image of one release while the next one rolls out', async () => {
  const ctx = setupTest();

  ctx.listMachines(
    [
      {
        id: '9e1a4c7b2d5f80',
        name: 'quiet-river-1204',
        state: 'started',
        config: {
          env: { GIT_SHA: '4b1d9e7c' },
          metadata: { fly_process_group: 'app' },
        },
        image_ref: {
          registry: 'ghcr.io',
          repository: 'acme/replay',
          digest: 'sha256:3f9c2a7e',
        },
      },
    ],
    [
      {
        id: '4d2b8f6a1c3e90',
        name: 'bold-meadow-3381',
        state: 'started',
        config: {
          env: { GIT_SHA: 'a07f52c3' },
          metadata: { fly_process_group: 'app' },
        },
        image_ref: {
          registry: 'ghcr.io',
          repository: 'acme/replay',
          digest: 'sha256:b8d0f2a4',
        },
      },
    ],
  );

  const fleet = await readEngineFleet('replay');

  expect(fleet).toStrictEqual({
    deployedSHA: '4b1d9e7c',
    image: { digest: 'sha256:3f9c2a7e', repository: 'ghcr.io/acme/replay', tag: null },
  });
});

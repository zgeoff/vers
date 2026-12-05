import { expect, test } from 'bun:test';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { updateEnv } from '@zgeoff/testing';
import { createStubBin } from '@zgeoff/testing/bin';
import { createTempDir } from '@zgeoff/testing/fs';
import { readFleetImage } from './read-fleet-image';

function setupTest() {
  const stubDirectory = createTempDir('stubs').path;
  const machinesPath = join(stubDirectory, 'machines.json');

  updateEnv('PATH', `${stubDirectory}:${process.env['PATH'] ?? ''}`);
  createStubBin(stubDirectory, 'flyctl', { script: `#!/bin/sh\ncat "${machinesPath}"\n` });

  return {
    listMachines: (machines: ReadonlyArray<unknown>) => {
      writeFileSync(machinesPath, JSON.stringify(machines));
    },
  };
}

test('it reads a fleet deployed by digest as the digest with no tag', async () => {
  const ctx = setupTest();

  ctx.listMachines([
    {
      id: '9e1a4c7b2d5f80',
      state: 'started',
      config: { metadata: { fly_process_group: 'app' } },
      image_ref: {
        registry: 'ghcr.io',
        repository: 'acme/ledger-api',
        digest: 'sha256:3f9c2a7e1b0d4c6a8e5f7b9d1c3e5a7f9b2d4c6e8a0f1b3d5c7e9a2b4d6f8c0e',
        labels: { 'org.opencontainers.image.source': 'https://github.com/acme/ledger' },
      },
    },
    {
      id: '4d2b8f6a1c3e90',
      state: 'stopped',
      config: { metadata: { fly_process_group: 'app' } },
      image_ref: {
        registry: 'ghcr.io',
        repository: 'acme/ledger-api',
        digest: 'sha256:3f9c2a7e1b0d4c6a8e5f7b9d1c3e5a7f9b2d4c6e8a0f1b3d5c7e9a2b4d6f8c0e',
        labels: { 'org.opencontainers.image.source': 'https://github.com/acme/ledger' },
      },
    },
  ]);

  const image = await readFleetImage('ledger-api');

  expect(image).toStrictEqual({
    digest: 'sha256:3f9c2a7e1b0d4c6a8e5f7b9d1c3e5a7f9b2d4c6e8a0f1b3d5c7e9a2b4d6f8c0e',
    repository: 'ghcr.io/acme/ledger-api',
    tag: null,
  });
});

test('it reads a tagged fleet as its tag and digest', async () => {
  const ctx = setupTest();

  ctx.listMachines([
    {
      id: '9e1a4c7b2d5f80',
      state: 'started',
      config: { metadata: { fly_process_group: 'app' } },
      image_ref: {
        registry: 'ghcr.io',
        repository: 'acme/dashboard',
        tag: '2.4.1',
        digest: 'sha256:7a1c3e5b9d2f4a6c8e0b1d3f5a7c9e2b4d6f8a0c1e3b5d7f9a2c4e6b8d0f1a3c',
      },
    },
  ]);

  const image = await readFleetImage('dashboard');

  expect(image).toStrictEqual({
    digest: 'sha256:7a1c3e5b9d2f4a6c8e0b1d3f5a7c9e2b4d6f8a0c1e3b5d7f9a2c4e6b8d0f1a3c',
    repository: 'ghcr.io/acme/dashboard',
    tag: '2.4.1',
  });
});

test('it reads no single image from service machines on two digests', async () => {
  const ctx = setupTest();

  ctx.listMachines([
    {
      id: '9e1a4c7b2d5f80',
      state: 'started',
      config: { metadata: { fly_process_group: 'app' } },
      image_ref: {
        registry: 'ghcr.io',
        repository: 'acme/ledger-api',
        digest: 'sha256:3f9c2a7e1b0d4c6a8e5f7b9d1c3e5a7f9b2d4c6e8a0f1b3d5c7e9a2b4d6f8c0e',
      },
    },
    {
      id: '4d2b8f6a1c3e90',
      state: 'started',
      config: { metadata: { fly_process_group: 'app' } },
      image_ref: {
        registry: 'ghcr.io',
        repository: 'acme/ledger-api',
        digest: 'sha256:b8d0f2a4c6e8b1d3f5a7c9e0b2d4f6a8c1e3b5d7f9a0c2e4b6d8f1a3c5e7b9d0',
      },
    },
  ]);

  const image = await readFleetImage('ledger-api');

  expect(image).toBeNull();
});

test('it reads one image with no tag when its service machines share a digest under two tags', async () => {
  const ctx = setupTest();

  ctx.listMachines([
    {
      id: '9e1a4c7b2d5f80',
      state: 'started',
      config: { metadata: { fly_process_group: 'app' } },
      image_ref: {
        registry: 'ghcr.io',
        repository: 'acme/dashboard',
        tag: '2.4.1',
        digest: 'sha256:7a1c3e5b9d2f4a6c8e0b1d3f5a7c9e2b4d6f8a0c1e3b5d7f9a2c4e6b8d0f1a3c',
      },
    },
    {
      id: '4d2b8f6a1c3e90',
      state: 'started',
      config: { metadata: { fly_process_group: 'app' } },
      image_ref: {
        registry: 'ghcr.io',
        repository: 'acme/dashboard',
        digest: 'sha256:7a1c3e5b9d2f4a6c8e0b1d3f5a7c9e2b4d6f8a0c1e3b5d7f9a2c4e6b8d0f1a3c',
      },
    },
  ]);

  const image = await readFleetImage('dashboard');

  expect(image).toStrictEqual({
    digest: 'sha256:7a1c3e5b9d2f4a6c8e0b1d3f5a7c9e2b4d6f8a0c1e3b5d7f9a2c4e6b8d0f1a3c',
    repository: 'ghcr.io/acme/dashboard',
    tag: null,
  });
});

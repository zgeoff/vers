import { expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { updateEnv } from '@zgeoff/testing';
import { createStubBin } from '@zgeoff/testing/bin';
import { createTempDir } from '@zgeoff/testing/fs';
import { applySimVersionActions } from './apply-sim-version-actions';

test('it runs a provider machine that Fly never stops and always restarts', async () => {
  const stubDirectory = createTempDir('stubs').path;

  updateEnv('PATH', `${stubDirectory}:${process.env['PATH'] ?? ''}`);
  updateEnv('SERVICE_AUTH_JWKS', '{"keys":[]}');

  const flyctlPath = createStubBin(stubDirectory, 'flyctl', {
    script: `#!/bin/sh\necho "$*" >> "$(dirname "$0")/calls"`,
  }).path;

  await applySimVersionActions([
    {
      app: 'vers-replay-4f0c2e9a',
      image: 'ghcr.io/zgeoff/vers-service-replay@sha256:3be12c2c',
      kind: 'run-provider-machine',
      region: 'syd',
    },
  ]);

  const calls = await readFile(join(dirname(flyctlPath), 'calls'), 'utf8');

  expect(calls.trimEnd()).toBe(
    'machine run ghcr.io/zgeoff/vers-service-replay@sha256:3be12c2c provider -a vers-replay-4f0c2e9a --region syd --port 80:3000/tcp:http --autostart=false --autostop=off --restart always --vm-memory 256 --detach --env SERVICE_AUTH_JWKS={"keys":[]}',
  );
});

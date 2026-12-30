import { expect, test } from 'bun:test';
import { updateEnv } from '@zgeoff/testing';
import { createStubBin } from '@zgeoff/testing/bin';
import { createTempDir } from '@zgeoff/testing/fs';
import { pinImageRef } from './pin-image-ref';

function setupTest(script: (digest: string) => string) {
  const digest = `sha256:${'ab12'.repeat(16)}`;
  const stubDirectory = createTempDir('stubs').path;

  updateEnv('PATH', `${stubDirectory}:${process.env['PATH'] ?? ''}`);
  createStubBin(stubDirectory, 'docker', { script: `#!/bin/sh\n${script(digest)}` });

  return { digest, stubDirectory };
}

test("it replaces the ref's tag with the digest of the stored image", async () => {
  const ctx = setupTest((digest) => `echo ${digest}`);

  const pinned = await pinImageRef('registry.fly.io/vers-app-web:deployment-a1b2c3d');

  expect(pinned).toBe(`registry.fly.io/vers-app-web@${ctx.digest}`);
});

test('it asks docker for the digest of the ref', async () => {
  const ctx = setupTest((digest) => `echo "$*" > "$(dirname "$0")/args"\necho ${digest}`);

  await pinImageRef('registry.fly.io/vers-app-web:deployment-a1b2c3d');

  const args = await Bun.file(`${ctx.stubDirectory}/args`).text();

  expect(args).toBe(
    'buildx imagetools inspect registry.fly.io/vers-app-web:deployment-a1b2c3d --format {{.Manifest.Digest}}\n',
  );
});

test('it fails when the registry holds no image for the ref', async () => {
  setupTest(() => "echo 'manifest unknown' >&2; exit 1");

  await expect(
    pinImageRef('registry.fly.io/vers-app-web:deployment-a1b2c3d', { retryDelaysMs: [0, 0] }),
  ).rejects.toThrowWithMessage(
    Error,
    'registry.fly.io/vers-app-web:deployment-a1b2c3d has no stored image to pin: manifest unknown',
  );
});

test('it fails when docker prints something that is not a digest', async () => {
  setupTest(() => 'echo not-a-digest');

  await expect(
    pinImageRef('registry.fly.io/vers-app-web:deployment-a1b2c3d', { retryDelaysMs: [0, 0] }),
  ).rejects.toThrowWithMessage(
    Error,
    'registry.fly.io/vers-app-web:deployment-a1b2c3d has no stored image to pin: not-a-digest',
  );
});

test('it pins the image when a read fails and a later read finds it', async () => {
  const ctx = setupTest(
    (digest) => `reads_path="$(dirname "$0")/reads"
echo x >> "$reads_path"
if [ "$(wc -l < "$reads_path")" -lt 3 ]; then echo 'not found' >&2; exit 1; fi
echo ${digest}`,
  );

  const pinned = await pinImageRef('registry.fly.io/vers-app-web:deployment-a1b2c3d', {
    retryDelaysMs: [0, 0, 0],
  });

  expect(pinned).toBe(`registry.fly.io/vers-app-web@${ctx.digest}`);
});

test('it reads the registry once more for each retry delay before it fails', async () => {
  const ctx = setupTest(() => `echo x >> "$(dirname "$0")/reads"\necho 'not found' >&2; exit 1`);

  await expect(
    pinImageRef('registry.fly.io/vers-app-web:deployment-a1b2c3d', { retryDelaysMs: [0, 0] }),
  ).rejects.toThrowWithMessage(
    Error,
    'registry.fly.io/vers-app-web:deployment-a1b2c3d has no stored image to pin: not found',
  );

  const reads = await Bun.file(`${ctx.stubDirectory}/reads`).text();

  expect(reads).toBe('x\nx\nx\n');
});

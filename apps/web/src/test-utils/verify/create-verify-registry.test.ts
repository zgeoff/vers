import { expect, test } from 'bun:test';
import { updateEnv } from '@zgeoff/testing';
import { createVerifyRegistry } from './create-verify-registry';

function setupTest() {
  return {
    registry: createVerifyRegistry({ chromiumLauncher: 'chromium-launcher', devtoolsPort: 9222 }),
  };
}

test('it attaches to the workshop without endpoints or drivers', () => {
  const ctx = setupTest();
  const target = ctx.registry.targets.get('workshop');

  expect(target).toMatchObject({ mode: 'attach', access: 'read-write', evidence: 'local' });
  expect(target?.drivers).toBeUndefined();
  expect(target?.endpoints).toBeUndefined();

  expect(ctx.registry.features).toContainEqual(
    expect.objectContaining({ name: 'workshop-fights' }),
  );
});

test('it uploads the evidence of the local and prod targets to the file host', () => {
  const registry = setupTest().registry;

  expect(registry.targets.get('local')?.evidence).toBe('upload');
  expect(registry.targets.get('prod')?.evidence).toBe('upload');
});

test('it lets an agent click on the live site, and keeps prod read-only', () => {
  const targets = setupTest().registry.targets;

  expect(targets.get('live')).toMatchObject({ mode: 'attach', access: 'read-write' });
  expect(targets.get('prod')).toMatchObject({ mode: 'attach', access: 'read-only' });
});

test("it scrubs the test account's password, and signs in to it on live and local alone", () => {
  const registry = setupTest().registry;

  expect(registry.secrets).toContain('VERS_TEST_ACCOUNT_PASSWORD');

  expect(registry.commands.get('action sign-in')).toMatchObject({
    kind: 'repo',
    info: { effect: 'write' },
    targets: ['live', 'local'],
  });
});

test('it reads the file host and its token from the variables the verify skill tells agents to set', () => {
  updateEnv('CLOUD_FILES_URL', 'https://files.example.test/api/files');
  updateEnv('CLOUD_FILES_TOKEN', 'test-upload-token');

  const uploader = setupTest().registry.hooks.upload;

  expect(uploader?.linkHosts).toStrictEqual(['files.example.test']);

  expect(uploader?.readSecrets?.()).toStrictEqual([
    { name: 'CLOUD_FILES_TOKEN', value: 'test-upload-token', origin: 'collected' },
  ]);
});

test('it launches the simulator without a browser and restricts its commands to that target', () => {
  const registry = setupTest().registry;

  expect(registry.features).toContainEqual(expect.objectContaining({ name: 'simulator' }));

  const target = registry.targets.get('simulator');

  expect(target).toMatchObject({ mode: 'launch', access: 'read-write', evidence: 'local' });
  expect(target?.drivers).toBeUndefined();

  expect(registry.commands.get('simulator start-fight')).toMatchObject({
    kind: 'repo',
    targets: ['simulator'],
  });
});

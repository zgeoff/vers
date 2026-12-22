import { expect, onTestFinished, test } from 'bun:test';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { updateEnv } from '@zgeoff/testing';
import { readTelemetryResource } from './read-telemetry-resource';

test('it tags the service name and the deployment environment from NODE_ENV', () => {
  updateEnv('FLY_IMAGE_REF', undefined);

  const resource = readTelemetryResource({ serviceName: 'test-service' });

  expect(resource.attributes).toContainEntries([
    ['service.name', 'test-service'],
    ['deployment.environment.name', 'test'],
  ]);

  expect(resource.attributes).not.toContainKey('service.version');
});

test('it tags the service version from FLY_IMAGE_REF when set', () => {
  updateEnv('FLY_IMAGE_REF', 'registry.fly.io/vers-service:deployment-01ABC');

  const resource = readTelemetryResource({ serviceName: 'test-service' });

  expect(resource.attributes).toContainEntry([
    'service.version',
    'registry.fly.io/vers-service:deployment-01ABC',
  ]);
});

test('it tags the deployment environment of the run in a development build', async () => {
  const outdir = await fs.mkdtemp(path.join(os.tmpdir(), 'telemetry-resource-'));

  onTestFinished(async () => {
    await fs.rm(outdir, { force: true, recursive: true });
  });

  const source = path.join(import.meta.dirname, 'read-telemetry-resource.ts');
  const bundle = path.join(outdir, 'read-telemetry-resource.js');

  const build = Bun.spawnSync([
    'bun',
    'build',
    source,
    '--development',
    '--target=bun',
    `--outfile=${bundle}`,
  ]);

  expect(build.exitCode).toBe(0);

  const script = `
    import { readTelemetryResource } from ${JSON.stringify(bundle)};
    const resource = readTelemetryResource({ serviceName: 'test-service' });
    process.stdout.write(String(resource.attributes['deployment.environment.name']));
  `;

  const run = Bun.spawnSync(['bun', '-e', script], {
    env: { ...process.env, NODE_ENV: 'production' },
  });

  expect(run.stdout.toString()).toBe('production');
});

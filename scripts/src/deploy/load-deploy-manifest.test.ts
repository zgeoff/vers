import { expect, test } from 'bun:test';
import path from 'node:path';
import { loadDeployManifest } from './load-deploy-manifest';

test('it gives every always-on app a fly.toml that keeps its machine running', async () => {
  const root = path.resolve(import.meta.dirname, '../../..');

  const manifest = await loadDeployManifest();

  const targets = manifest.apps.filter((target) => target.alwaysOn === true);

  const configs = await Promise.all(
    targets.map(async (target) => {
      const source = await Bun.file(path.join(root, target.configDir, 'fly.toml')).text();

      return Bun.TOML.parse(source);
    }),
  );

  expect(configs).toMatchObject(
    targets.map((target) => ({
      app: target.app,
      http_service: { auto_start_machines: false, auto_stop_machines: 'off' },
      restart: [{ policy: 'always' }],
    })),
  );
});

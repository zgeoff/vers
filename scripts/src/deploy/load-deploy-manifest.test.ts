import { expect, test } from 'bun:test';
import path from 'node:path';
import { loadDeployManifest } from './load-deploy-manifest';

test('it gives every app a fly.toml that keeps its machine running', async () => {
  const root = path.resolve(import.meta.dirname, '../../..');

  const manifest = await loadDeployManifest();

  const configs = await Promise.all(
    manifest.apps.map(async (target) => {
      const source = await Bun.file(path.join(root, target.configDir, 'fly.toml')).text();

      return Bun.TOML.parse(source);
    }),
  );

  const stopSettings = { auto_start_machines: false, auto_stop_machines: 'off' };

  expect(configs).toMatchObject(
    manifest.apps.map((target) => ({ app: target.app, http_service: stopSettings })),
  );
});

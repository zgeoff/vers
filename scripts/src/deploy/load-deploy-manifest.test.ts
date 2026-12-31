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

  const stopSettings = { auto_start_machines: false, auto_stop_machines: 'off' };

  expect(configs).toMatchObject([
    { app: 'vers-service-accounts', http_service: stopSettings },
    { app: 'vers-service-activity', http_service: stopSettings },
    { app: 'vers-service-avatar', http_service: stopSettings },
    { app: 'vers-service-keys', http_service: stopSettings },
    { app: 'vers-service-replay', http_service: stopSettings },
    { app: 'vers-service-game', http_service: stopSettings },
    { app: 'vers-service-features', http_service: stopSettings },
    { app: 'vers-service-game-keys', http_service: stopSettings },
    { app: 'vers-service-game-replay', http_service: stopSettings },
    { app: 'vers-app-web', http_service: stopSettings },
    { app: 'vers-bugsink', http_service: stopSettings },
    { app: 'vers-umami', http_service: stopSettings },
  ]);
});

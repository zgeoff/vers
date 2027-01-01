import { expect, onTestFinished, test } from 'bun:test';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { z } from 'zod';
import { readImportFaults } from './read-import-faults';
import { readImportZones } from './read-import-zones';
import { readRulesPackages } from './read-rules-packages';

function setupTest() {
  const directory = mkdtempSync(join(tmpdir(), 'vers-import-rules-'));

  onTestFinished(() => {
    rmSync(directory, { recursive: true, force: true });
  });

  return { directory };
}

test('it refuses a planted mistake with each import rule', () => {
  const ctx = setupTest();

  const plants = [
    {
      path: 'modules/planted-toy/package.json',
      source: '{"name":"@vers/planted-toy","exports":{".":"./src/index.ts"}}',
      rules: [],
    },
    {
      path: 'modules/effect-planted/package.json',
      source: '{"name":"@vers/effect-planted","exports":{".":"./src/index.ts"}}',
      rules: [],
    },
    { path: 'modules/planted-toy/src/index.ts', source: 'export const toy = 1;', rules: [] },
    {
      path: 'modules/play/src/planted-toy.ts',
      source: "import '@vers/planted-toy';",
      rules: ['Only a generated list imports a feature or an effect'],
    },
    {
      path: 'modules/play/src/planted-toy.test.ts',
      source: "import '../../planted-toy/src/index';",
      rules: ['Only a generated list imports a feature or an effect'],
    },
    {
      path: 'modules/rules/src/planted-effect.ts',
      source: "import '@vers/effect-planted';",
      rules: ['Only a generated list imports a feature or an effect'],
    },
    {
      path: 'modules/play/src/planted-toy.generated.ts',
      source: "import '@vers/planted-toy';",
      rules: ['Only a generated list imports a feature or an effect'],
    },
    {
      path: 'services/game/src/planted-toy.ts',
      source: "import '@vers/planted-toy';",
      rules: ['Only a generated list imports a feature or an effect'],
    },
    {
      path: 'modules/other-toy/src/planted-toy.ts',
      source: "import '@vers/planted-toy';",
      rules: ['Only a generated list imports a feature or an effect'],
    },
    {
      path: 'modules/other-toy/src/planted-path.ts',
      source: "export { toy } from '../../planted-toy/src/index';",
      rules: ['Only a generated list imports a feature or an effect'],
    },
    {
      path: 'modules/other-toy/src/planted-play.ts',
      source: "import '@vers/play';",
      rules: ['A feature imports only the kit, items and libs'],
    },
    {
      path: 'modules/other-toy/src/planted-fight.ts',
      source: "import '@vers/fight';",
      rules: ['A feature imports only the kit, items and libs'],
    },
    {
      path: 'modules/effect-planted/src/planted-stats.ts',
      source: "import '@vers/stats';",
      rules: ['An effect imports only the fight and libs'],
    },
    {
      path: 'modules/effect-planted/src/planted-rules.ts',
      source: "import '@vers/rules';",
      rules: ['An effect imports only the fight and libs'],
    },
    {
      path: 'modules/game-client/src/planted-toy/planted-game.ts',
      source: "import '@vers/game-contract';",
      rules: ['A screen never talks to a server'],
    },
    {
      path: 'modules/game-client/src/planted-toy/planted-rules.ts',
      source: "import '@vers/fight';",
      rules: ["The game client imports only the map's rules and libs"],
    },
    {
      path: 'modules/fight/src/planted-server.ts',
      source: "import '@vers/game';",
      rules: ['A module imports only modules and libs'],
    },
    { path: 'services/game/src/planted-target.ts', source: 'export const target = 1;', rules: [] },
    {
      path: 'modules/fight/src/planted-path.ts',
      source: "export { target } from '../../../services/game/src/planted-target';",
      rules: ['A module imports only modules and libs'],
    },
    {
      path: 'libs/report/src/planted-module.ts',
      source: "export const item = import('@vers/item');",
      rules: ['A lib imports only libs'],
    },
    {
      path: 'adapters/game-http/src/planted-module.ts',
      source: "import '@vers/item';",
      rules: ['An adapter for play imports only play and libs'],
    },
    {
      path: 'adapters/device-http/src/planted-module.ts',
      source: "import '@vers/play';",
      rules: ['An adapter for the device imports only the device and libs'],
    },
    {
      path: 'adapters/file-copies-litestream/src/planted-module.ts',
      source: "import '@vers/play';",
      rules: ['An adapter for files imports only modules/sqlite and libs'],
    },
    {
      path: 'adapters/drafts-disk/src/planted-module.ts',
      source: "import '@vers/play';",
      rules: ['An adapter for the workshop imports only the workshop and libs'],
    },
    {
      path: 'apps/web/src/planted-workshop.ts',
      source: "import type { Estimate } from '@vers/workshop-contract';",
      rules: ['The game never imports the workshop'],
    },
    {
      path: 'modules/play/src/planted-workshop.ts',
      source: "import '@vers/workshop';",
      rules: ['The game never imports the workshop'],
    },
    {
      path: 'adapters/telemetry-otel/src/planted-module.ts',
      source: "import '@vers/play';",
      rules: ['This adapter imports only libs'],
    },
    {
      path: 'modules/feature/src/planted-file.ts',
      source: "import '@vers/sqlite-bun';",
      rules: ['Only tests open a SQLite file in a module or another adapter'],
    },
    {
      path: 'services/game/src/planted-ledger.ts',
      source: "import type { Ledger } from '@vers/ledger';",
      rules: ['Only modules/play imports the ledger'],
    },
    {
      path: 'modules/other-toy/src/planted-ledger.ts',
      source: "export * from '@vers/ledger';",
      rules: [
        'A feature imports only the kit, items and libs',
        'Only modules/play imports the ledger',
      ],
    },
    {
      path: 'services/game/src/planted-service.ts',
      source: "import '@vers/keys';",
      rules: ['A service never imports another service or an app'],
    },
    {
      path: 'services/game/src/planted-original.ts',
      source: "import '@vers/service-activity';",
      rules: ['A service never imports another service or an app'],
    },
    {
      path: 'services/activity/src/planted-new.ts',
      source: "import '@vers/game';",
      rules: ['An original service never imports a new service or an app'],
    },
    {
      path: 'libs/game/idle-client/src/planted-service.ts',
      source: "import '@vers/game';",
      rules: ['An original lib or a script never imports a service or an app'],
    },
    {
      path: 'scripts/src/planted-service.ts',
      source: "import '@vers/service-activity';",
      rules: ['An original lib or a script never imports a service or an app'],
    },
    {
      path: 'services/game/src/planted-app.ts',
      source: "import '@vers/web/forwarding';",
      rules: ['A service never imports another service or an app'],
    },
    {
      path: 'apps/web/src/planted-service.ts',
      source: "import '@vers/keys';",
      rules: ['An app never imports a service'],
    },
    {
      path: 'apps/web/src/planted-app.ts',
      source: "import '@vers/desktop/start-program';",
      rules: ['An app never imports another app'],
    },
    {
      path: 'apps/web/src/planted-secret.ts',
      source: "import '@vers/worldmap-content';",
      rules: ['Only a server imports the original server-only code'],
    },
    {
      path: 'libs/game/idle-client/src/planted-secret.ts',
      source: "import '@vers/worldmap-content';",
      rules: ['Only a server imports the original server-only code'],
    },
    {
      path: 'services/game/src/planted-adapter.ts',
      source: "import '@vers/keys-http';",
      rules: ['Only a start file imports an adapter'],
    },
    {
      path: 'services/game/src/start-planted.ts',
      source: "import '@vers/local-game';",
      rules: ["Only an app's start file imports the local game"],
    },
    {
      path: 'apps/web/src/shared/planted-device.ts',
      source: "import '@vers/device';",
      rules: ["Only an app's start file runs the device"],
    },
    {
      path: 'modules/device/src/planted-screen.ts',
      source: "import '@vers/game-client/rendering';",
      rules: ['The device and the rules import no screen'],
    },
    {
      path: 'modules/game-client/src/planted-device.ts',
      source: "import '@vers/device';",
      rules: ["The game client imports only the map's rules and libs"],
    },
    {
      path: 'modules/game-client/src/planted-fight.test.ts',
      source: "import '@vers/fight';",
      rules: ["The game client imports only the map's rules and libs"],
    },
    {
      path: 'modules/game-client/src/planted-toy/planted-yes.ts',
      source: "import '@vers/accounts-contract';",
      rules: ['A screen never talks to a server'],
    },
    {
      path: 'modules/game-client/src/planted-router.ts',
      source: "import '@tanstack/react-router';",
      rules: ['The game client uses no router'],
    },
    {
      path: 'modules/fight/src/planted-look.ts',
      source: "import '@vers/design-system';",
      rules: ['The device and the rules import no screen'],
    },
    {
      path: 'apps/web/src/planted-test-code.ts',
      source: "import '@vers/test-utils';",
      rules: ['Only tests import test code'],
    },
    {
      path: 'adapters/device-browser/src/planted-store-cases.ts',
      source: "import '@vers/device/test-utils/collect-store-cases';",
      rules: ['Only tests import test code'],
    },
    {
      path: 'services/game/src/planted-bun-sqlite.ts',
      source: "import 'bun:sqlite';",
      rules: ["Only sqlite-bun opens a file with Bun's or Node's SQLite"],
    },
    {
      path: 'adapters/device-http/src/planted-node-sqlite.ts',
      source: "import 'node:sqlite';",
      rules: ["Only sqlite-bun opens a file with Bun's or Node's SQLite"],
    },
    {
      path: 'apps/web/src/shared/planted-device-types.ts',
      source: "import type { PlayStore } from '@vers/device/storage';",
      rules: ["Only an app's start file runs the device"],
    },
    {
      path: 'adapters/device-browser/src/planted-wasm.ts',
      source: "import '@sqlite.org/sqlite-wasm';",
      rules: ["Only sqlite-browser opens a file with SQLite's WebAssembly build"],
    },
    {
      path: 'modules/play/src/planted-kysely.ts',
      source: "import type { Kysely } from 'kysely';",
      rules: ['Only modules/sqlite builds queries with Kysely'],
    },
    {
      path: 'modules/device/src/planted-idb.ts',
      source: "import 'idb';",
      rules: ['Only device-browser talks to IndexedDB'],
    },
    {
      path: 'services/accounts/src/email/planted-resend.ts',
      source: "import { Resend } from 'resend';",
      rules: ['Only mail-resend sends email'],
    },
    {
      path: 'services/accounts/src/email/planted-mail.ts',
      source: "import type { EmailClient } from '@vers/mail-resend';",
      rules: ['Only a start file imports an adapter'],
    },
    {
      path: 'services/game/src/planted-telemetry.ts',
      source: "import '@opentelemetry/sdk-metrics';",
      rules: ['Only telemetry-otel sends telemetry'],
    },
    {
      path: 'modules/device/src/planted-react.ts',
      source: "import 'react';",
      rules: ['Only the game client draws'],
    },
    {
      path: 'adapters/planted-system/src/index.ts',
      source: "import '@vers/trace';",
      rules: ['Each package has a place'],
    },
    {
      path: 'modules/play/src/planted-dynamic.ts',
      source: 'export const load = (name: string) => import(name);',
      rules: ['Each import can be checked'],
    },
  ];

  const files = Object.fromEntries(plants.map((plant) => [plant.path, plant.source]));
  const expected = Object.fromEntries(plants.map((plant) => [plant.path, plant.rules]));

  expect(readImportFaults(ctx.directory, files)).toStrictEqual(expected);

  const planted = new Set(plants.flatMap((plant) => plant.rules));

  expect([...planted].toSorted()).toStrictEqual(readImportZones().names.toSorted());
});

test('it refuses a screen in every package that the rules file is built from', async () => {
  const ctx = setupTest();

  const packages = await readRulesPackages();

  const files = Object.fromEntries(
    packages.map((path) => [`${path}/src/planted-screen.ts`, "import '@vers/design-system';"]),
  );

  const refused = Object.fromEntries(
    Object.keys(files).map((path) => [path, ['The device and the rules import no screen']]),
  );

  expect(readImportFaults(ctx.directory, files)).toStrictEqual(refused);
});

test('it accepts the imports that each kind of file is allowed', () => {
  const ctx = setupTest();

  const files = {
    'modules/planted-toy/package.json':
      '{"name":"@vers/planted-toy","exports":{".":"./src/index.ts"}}',
    'modules/planted-toy/src/own.ts': 'export const own = 1;',
    'modules/effect-planted/src/own.ts': 'export const own = 1;',
    'modules/planted-toy/src/planted.ts':
      "import '@vers/feature'; import '@vers/item'; import '@vers/ledger-contract'; import './own';",
    'modules/effect-planted/src/planted.ts':
      "import '@vers/fight'; import '@vers/report'; import './own';",
    'modules/planted-toy-and-other/src/planted.ts':
      "import '@vers/planted-toy'; import '@vers/feature';",
    'services/features/src/features.generated.ts': "import '@vers/planted-toy';",
    'testing/planted-toy-suite/e2e/planted.test.ts': "import '@vers/planted-toy';",
    'modules/play/src/planted-ledger.ts': "import '@vers/ledger';",
    'modules/play/src/planted.test.ts': "import '@vers/sqlite-bun';",
    'modules/play/src/planted-screen.test.tsx': "import '@vers/sqlite-browser';",
    'modules/play/src/test-utils/planted.ts': "import '@vers/sqlite-bun';",
    'services/game/src/start-planted.ts': "import '@vers/keys-http';",
    'apps/web/src/planted-worker.ts': "import '@vers/device';",
    'apps/offline/src/start-planted.ts': "import '@vers/local-game';",
    'apps/workshop-web/src/planted.ts': "import '@vers/workshop-contract';",
    'apps/web/src/planted.test.ts': "import '@vers/test-utils';",
    'services/activity/src/planted.ts': "import '@vers/worldmap-content';",
    'testing/foundation/src/planted.ts': "import '@vers/game'; import '@vers/ledger';",
  };

  expect(Object.values(readImportFaults(ctx.directory, files)).flat()).toStrictEqual([]);
});

test('it refuses test code under each name that a package exports it by', () => {
  const ctx = setupTest();
  const repo = resolve(import.meta.dir, '../../..');
  const targets = z.record(z.string(), z.json());
  const manifest = z.object({ name: z.string(), exports: targets });
  const files: Record<string, string> = {};

  for (const folder of readImportZones().zones.workspaces) {
    for (const path of new Bun.Glob(`${folder}/package.json`).scanSync(repo)) {
      const source: unknown = JSON.parse(readFileSync(join(repo, path), 'utf8'));
      const parsed = manifest.safeParse(source);

      for (const [entry, target] of Object.entries(parsed.data?.exports ?? {})) {
        if (
          /\/(?:test-utils|mocks|examples|test-setup)[/.]|\.(?:test|spec|bench)\./u.test(
            JSON.stringify(target),
          )
        ) {
          const specifier = `${parsed.data?.name}${entry.slice(1)}`;

          files[`apps/web/src/planted-${Object.keys(files).length}.ts`] = `import '${specifier}';`;
        }
      }
    }
  }

  const faults = Object.values(readImportFaults(ctx.directory, files));

  expect(faults).not.toBeEmpty();

  expect(faults).toSatisfyAll((rules: ReadonlyArray<string>) =>
    rules.includes('Only tests import test code'),
  );
});

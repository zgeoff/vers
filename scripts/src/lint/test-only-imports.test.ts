import { expect, onTestFinished, test } from 'bun:test';
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { z } from 'zod';

interface ExportConditions {
  readonly [condition: string]: string | ExportConditions;
}

function setupTest() {
  const root = resolve(import.meta.dir, '../../..');
  const directory = mkdtempSync(join(tmpdir(), 'vers-test-only-imports-'));

  onTestFinished(() => {
    rmSync(directory, { recursive: true, force: true });
  });

  mkdirSync(join(directory, '.git'));

  for (const path of ['walls.json', 'scripts/src/lint']) {
    cpSync(join(root, path), join(directory, path), { recursive: true });
  }

  mkdirSync(join(directory, 'node_modules/@vers'), { recursive: true });

  const writeFile = (path: string, content: string) => {
    const file = join(directory, path);

    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content);
  };

  const configPath = join(root, '.oxlintrc.json');
  const configText = readFileSync(configPath, 'utf8');

  const shippingConfig = z
    .object({
      jsPlugins: z.array(z.string()),
      rules: z.object({ 'vers/test-only-imports': z.literal('error') }),
    })
    .parse(Bun.JSONC.parse(configText));

  writeFile(
    '.oxlintrc.json',
    JSON.stringify({
      categories: { correctness: 'off' },
      jsPlugins: shippingConfig.jsPlugins.filter((plugin) => plugin.startsWith('./scripts/')),
      rules: { ...shippingConfig.rules, 'no-debugger': 'error' },
    }),
  );

  const writePackage = (path: string, name: string, exports: ExportConditions) => {
    writeFile(
      join(path, 'package.json'),
      JSON.stringify({
        name: `@vers/${name}`,
        type: 'module',
        exports,
      }),
    );

    symlinkSync(join(directory, path), join(directory, 'node_modules/@vers', name));
  };

  writePackage('testing/ledger-checks', 'ledger-checks', { '.': './src/check-committed-batch.ts' });

  writeFile(
    'testing/ledger-checks/src/check-committed-batch.ts',
    'export const checkCommittedBatch = 1;',
  );

  writePackage('testing/wall-fixture', 'wall-fixture', {
    '.': './src/index.ts',
    './browser': './src/browser.ts',
  });

  writeFile('testing/wall-fixture/src/index.ts', 'export const fixture = 1;');
  writeFile('testing/wall-fixture/src/browser.ts', 'export const fixture = 2;');
  writeFile('testing/wall-fixture/src/private.ts', 'export const fixture = 3;');
  writeFile('testing/wall-fixture/src/private-types.d.ts', 'export type Fixture = number;');

  writePackage('modules/simulation/effect-bleeding', 'effect-bleeding', {
    './examples': './src/examples.ts',
    './sample': './src/examples.ts',
    './conditional': { import: './src/examples.ts', default: './src/ordinary.ts' },
    './client': {
      node: './src/ordinary.ts',
      browser: './src/examples.ts',
      default: './src/ordinary.ts',
    },
    './server': {
      node: { module: './src/examples.ts', default: './src/ordinary.ts' },
      default: './src/ordinary.ts',
    },
    './react-server': { 'react-server': './src/examples.ts', default: './src/ordinary.ts' },
    './typed': { types: './src/examples.ts', default: './src/ordinary.ts' },
    './ordinary': './src/ordinary.ts',
  });

  writeFile(
    'modules/simulation/effect-bleeding/src/examples.ts',
    'export const fixture = 4; export type Fixture = number;',
  );

  writeFile('modules/simulation/effect-bleeding/src/ordinary.ts', 'export const fixture = 5;');
  writePackage('testing/test-utils', 'test-utils', { '.': './src/index.ts' });
  writeFile('testing/test-utils/src/index.ts', 'export const fixture = 6;');

  writePackage('testing/sqlite-test', 'sqlite-test', {
    './bun': './src/bun.ts',
    './browser': './src/browser.ts',
  });

  writeFile('testing/sqlite-test/src/bun.ts', "export { openBunEngine } from '@vers/sqlite-bun';");

  writeFile(
    'testing/sqlite-test/src/browser.ts',
    "export { openBrowserFiles } from '@vers/sqlite-browser';",
  );

  const deviceText = readFileSync(join(root, 'modules/device/package.json'), 'utf8');

  const device = z
    .object({ exports: z.record(z.string(), z.string()) })
    .parse(JSON.parse(deviceText));

  writePackage('modules/device', 'device', device.exports);

  writeFile(
    'modules/device/src/examples/collect-store-cases.ts',
    'export const collectStoreCases = 7;',
  );

  writeFile('modules/device/src/store/index.ts', 'export const createPlayStore = 8;');
  writeFile('modules/simulation/avatar/src/test-utils/starter.ts', 'export const fixture = 9;');

  writePackage('modules/simulation/avatar', 'avatar', {
    './fixtures': './src/test-utils/starter.ts',
  });

  const runLint = async (path: string, source: string) => {
    const name = /^(?<package>(?:apps|modules)\/[^/]+)/u.exec(path)?.groups?.['package'];

    writeFile(
      join(name ?? 'scripts', 'package.json'),
      JSON.stringify({
        name: '@vers/importer',
        type: 'module',
        dependencies: {
          '@vers/ledger-checks': 'workspace:*',
          '@vers/wall-fixture': 'workspace:*',
          '@vers/sqlite-test': 'workspace:*',
          '@vers/effect-bleeding': 'workspace:*',
          '@vers/test-utils': 'workspace:*',
        },
        imports: { '#fixture': '@vers/wall-fixture/browser' },
      }),
    );

    writeFile(path, source);

    const child = Bun.spawn([join(root, 'node_modules/.bin/oxlint'), '-f', 'json', path], {
      cwd: directory,
      detached: true,
      stdout: 'pipe',
      stderr: 'inherit',
    });

    onTestFinished(async () => {
      try {
        process.kill(-child.pid, 'SIGKILL');
      } catch (error) {
        if (!(error instanceof Error && 'code' in error && error.code === 'ESRCH')) {
          throw error;
        }
      }

      await child.exited;
    });

    const stdout = await new Response(child.stdout).text();

    const diagnostic = z.object({ filename: z.string(), message: z.string(), code: z.string() });
    const report = z.object({ diagnostics: z.array(diagnostic) }).parse(JSON.parse(stdout));

    return { exitCode: await child.exited, diagnostics: report.diagnostics };
  };

  return { directory, runLint };
}

test.each([
  [
    'apps/web/src/server.ts',
    "import { checkCommittedBatch } from '@vers/ledger-checks';",
    'testing/ledger-checks/src/check-committed-batch.ts',
  ],
  [
    'apps/web/src/server.ts',
    "export * from '@vers/ledger-checks';",
    'testing/ledger-checks/src/check-committed-batch.ts',
  ],
  [
    'apps/web/src/server.ts',
    "await import('@vers/ledger-checks');",
    'testing/ledger-checks/src/check-committed-batch.ts',
  ],
  [
    'apps/web/src/server.ts',
    "export { fixture } from '@vers/effect-bleeding/server';",
    'modules/simulation/effect-bleeding/src/examples.ts',
  ],
  [
    'apps/web/src/server.ts',
    "export { fixture } from '@vers/effect-bleeding/react-server';",
    'modules/simulation/effect-bleeding/src/examples.ts',
  ],
  [
    'apps/web/src/server.ts',
    "export type { Fixture } from '../../../testing/wall-fixture/src/private-types.jsx';",
    'testing/wall-fixture/src/private-types.d.ts',
  ],
  [
    'apps/web/src/server.ts',
    "export { fixture } from '@vers/test-utils';",
    'testing/test-utils/src/index.ts',
  ],
  [
    'apps/web/src/client.tsx',
    "export { fixture } from '@vers/effect-bleeding/client';",
    'modules/simulation/effect-bleeding/src/examples.ts',
  ],
  [
    'apps/web/src/server.ts',
    "export { fixture, type Fixture } from '@vers/effect-bleeding/typed';",
    'modules/simulation/effect-bleeding/src/examples.ts',
  ],
  [
    'apps/web/src/server.ts',
    "export type { Fixture } from '../../../testing/wall-fixture/src/private-types.js';",
    'testing/wall-fixture/src/private-types.d.ts',
  ],
  [
    'apps/workshop/src/main.ts',
    "export { fixture } from '@vers/effect-bleeding/conditional';",
    'modules/simulation/effect-bleeding/src/examples.ts',
  ],
  [
    'apps/workshop/src/main.ts',
    "export { fixture } from '@vers/test-utils';",
    'testing/test-utils/src/index.ts',
  ],
  [
    'apps/workshop/src/main.ts',
    "export { fixture } from '@vers/wall-fixture';",
    'testing/wall-fixture/src/index.ts',
  ],
  [
    'apps/web/src/server.ts',
    "export { fixture } from '@vers/wall-fixture/browser';",
    'testing/wall-fixture/src/browser.ts',
  ],
  [
    'modules/play/src/index.ts',
    "export { fixture } from '@vers/wall-fixture';",
    'testing/wall-fixture/src/index.ts',
  ],
  [
    'apps/workshop/src/main.ts',
    "export { fixture } from '../../../testing/wall-fixture/src/private';",
    'testing/wall-fixture/src/private.ts',
  ],
  ['apps/web/src/server.ts', "export * from '#fixture';", 'testing/wall-fixture/src/browser.ts'],
  [
    'modules/play/src/index.ts',
    "export type Fixture = typeof import('@vers/wall-fixture').fixture;",
    'testing/wall-fixture/src/index.ts',
  ],
  [
    'apps/workshop/src/main.ts',
    "import { fixture } from '@vers/effect-bleeding/examples'; export { fixture };",
    'modules/simulation/effect-bleeding/src/examples.ts',
  ],
  [
    'apps/web/src/server.ts',
    "export type { fixture } from '@vers/effect-bleeding/sample';",
    'modules/simulation/effect-bleeding/src/examples.ts',
  ],
  [
    'modules/play/src/index.ts',
    'export const sample = import(`@vers/effect-bleeding/sample`);',
    'modules/simulation/effect-bleeding/src/examples.ts',
  ],
  [
    'apps/web/src/lib/legacy.ts',
    "export * from '@vers/effect-bleeding/sample';",
    'modules/simulation/effect-bleeding/src/examples.ts',
  ],
  [
    'apps/workshop/src/main.ts',
    "export { openBunEngine } from '@vers/sqlite-test/bun';",
    'testing/sqlite-test/src/bun.ts',
  ],
  [
    'apps/workshop/src/main.ts',
    "export { openBrowserFiles } from '@vers/sqlite-test/browser';",
    'testing/sqlite-test/src/browser.ts',
  ],
  [
    'apps/web/src/server.ts',
    "export { openBunEngine } from '@vers/sqlite-test/bun';",
    'testing/sqlite-test/src/bun.ts',
  ],
  [
    'apps/web/src/server.ts',
    "export { openBrowserFiles } from '@vers/sqlite-test/browser';",
    'testing/sqlite-test/src/browser.ts',
  ],
  [
    'modules/play/src/index.ts',
    "export { openBunEngine } from '@vers/sqlite-test/bun';",
    'testing/sqlite-test/src/bun.ts',
  ],
  [
    'modules/play/src/index.ts',
    "export { openBrowserFiles } from '@vers/sqlite-test/browser';",
    'testing/sqlite-test/src/browser.ts',
  ],
  [
    'apps/web/src/fight/open-store.ts',
    "export { collectStoreCases } from '@vers/device/examples/store';",
    'modules/device/src/examples/collect-store-cases.ts',
  ],
  [
    'adapters/device-browser/src/open-browser-play-store.ts',
    "export { collectStoreCases } from '@vers/device/examples/store';",
    'modules/device/src/examples/collect-store-cases.ts',
  ],
  [
    'modules/simulation/rules/src/build-chains.ts',
    "export { fixture } from '@vers/avatar/fixtures';",
    'modules/simulation/avatar/src/test-utils/starter.ts',
  ],
  [
    'modules/simulation/avatar/src/pick-build.ts',
    "export { fixture } from './test-utils/starter';",
    'modules/simulation/avatar/src/test-utils/starter.ts',
  ],
])('it refuses a production import from %s using %s', async (path, source, target) => {
  const ctx = setupTest();

  const result = await ctx.runLint(path, source);

  expect(result).toStrictEqual({
    exitCode: 1,
    diagnostics: [
      {
        code: expect.stringContaining('test-only-imports'),
        filename: path,
        message: `Only tests can import ${target}.`,
      },
    ],
  });
});

test.each([
  [
    'testing/core-simulator/src/collect-broken-rules.ts',
    '@vers/ledger-checks',
    'checkCommittedBatch',
    'testing/ledger-checks/src/check-committed-batch.ts',
  ],
  [
    'apps/web/src/mocks/legacy.ts',
    '@vers/test-utils',
    'fixture',
    'testing/test-utils/src/index.ts',
  ],
  [
    'apps/workshop/src/main.test.ts',
    '@vers/sqlite-test/bun',
    'openBunEngine',
    'testing/sqlite-test/src/bun.ts',
  ],
  [
    'apps/web/src/server.test.ts',
    '@vers/sqlite-test/browser',
    'openBrowserFiles',
    'testing/sqlite-test/src/browser.ts',
  ],
  [
    'modules/play/src/index.test.ts',
    '@vers/effect-bleeding/examples',
    'fixture',
    'modules/simulation/effect-bleeding/src/examples.ts',
  ],
  [
    'apps/web/src/test-utils/wall-fixture.ts',
    '@vers/wall-fixture/browser',
    'fixture',
    'testing/wall-fixture/src/browser.ts',
  ],
  [
    'apps/web/src/server.ts',
    '@vers/effect-bleeding/ordinary',
    'fixture',
    'modules/simulation/effect-bleeding/src/ordinary.ts',
  ],
  [
    'testing/device-browser-test/src/browser/run-case.ts',
    '@vers/device/examples/store',
    'collectStoreCases',
    'modules/device/src/examples/collect-store-cases.ts',
  ],
  [
    'adapters/device-browser/src/open-browser-play-store.ts',
    '@vers/device/storage',
    'createPlayStore',
    'modules/device/src/store/index.ts',
  ],
  [
    'modules/simulation/fight/src/create-fight.bench.ts',
    '@vers/avatar/fixtures',
    'fixture',
    'modules/simulation/avatar/src/test-utils/starter.ts',
  ],
  [
    'modules/simulation/fight/src/examples.ts',
    '@vers/avatar/fixtures',
    'fixture',
    'modules/simulation/avatar/src/test-utils/starter.ts',
  ],
])('it allows %s to import %s', async (path, specifier, name, target) => {
  const ctx = setupTest();

  const result = await ctx.runLint(
    path,
    `import { ${name} } from '${specifier}'; export { ${name} };`,
  );

  const importer = dirname(join(ctx.directory, path));
  const resolved = Bun.resolveSync(specifier, importer);

  expect({
    ...result,
    target: relative(ctx.directory, resolved),
  }).toStrictEqual({ exitCode: 0, diagnostics: [], target });
});

test('it exposes a lint error in an otherwise allowed test file', async () => {
  const ctx = setupTest();
  const path = 'apps/web/src/server.test.ts';

  const result = await ctx.runLint(path, "export { fixture } from '@vers/wall-fixture'; debugger;");

  expect(result).toStrictEqual({
    exitCode: 1,
    diagnostics: [
      {
        code: expect.stringContaining('no-debugger'),
        filename: path,
        message: expect.stringContaining('debugger'),
      },
    ],
  });
});

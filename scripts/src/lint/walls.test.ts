import { expect, onTestFinished, test } from 'bun:test';
import { cpSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { z } from 'zod';

function setupTest() {
  const root = resolve(import.meta.dir, '../../..');
  const directory = mkdtempSync(join(tmpdir(), 'vers-walls-'));

  onTestFinished(() => {
    rmSync(directory, { recursive: true, force: true });
  });

  mkdirSync(join(directory, '.git'));
  symlinkSync(join(root, 'node_modules'), join(directory, 'node_modules'));

  for (const path of ['.oxlintrc.json', 'walls.json', 'scripts/src/lint']) {
    cpSync(join(root, path), join(directory, path), { recursive: true });
  }

  return { directory, root };
}

test('it identifies each planted lint fault in a copy of the workspace', async () => {
  const ctx = setupTest();

  const namedImport =
    "import { AsyncLocalStorage } from 'node:async_hooks'; export const storage = new AsyncLocalStorage();";

  const plants = {
    'modules/play/src/directory.ts': "import {buildStageInput} from '../../simulation/avatar/src'",
    'modules/play/src/encounter.ts': "import {buildEncounter} from '@vers/avatar'",
    'modules/play/src/bypass.ts': "import {buildStageInput} from '@vers/avatar'",
    'modules/simulation/rules/src/bypass.ts':
      "import {buildFightSample} from '@vers/rules/workshop'",
    'modules/play/src/released.ts': "import {buildFightSample as play} from '@vers/rules'",
    'modules/device/src/destructure.ts': 'const {buildFightSample:play}=rules',
    'modules/device/src/barrel.ts': "export * from '@vers/rules'",
    'modules/device/src/string.ts': "import {'buildFightSample' as play} from '@vers/rules'",
    'modules/device/src/indexed.ts': "const method='buildFightSample';rules[method](input)",
    'modules/device/src/alias.ts':
      "import * as file from '@vers/rules'; file.buildFightSample(input)",
    'modules/device/src/unrelated.ts':
      'const telemetry={buildFightSample(){}}; telemetry.buildFightSample()',
    'modules/device/src/local.ts':
      'const telemetry={buildFightSample:()=>{}}; telemetry.buildFightSample()',
    'modules/device/src/local-alias.ts':
      'const telemetry={buildFightSample(){}}; const metrics=telemetry; metrics.buildFightSample()',
    'modules/device/src/direct.ts': 'rules.buildFightSample(input)',
    'apps/web/src/sample.ts': "rules['buildFightSample'](input)",
    'modules/play/src/sample.ts': "export * from '@vers/rules/workshop'",
    'apps/offline/src/sample.ts': "import('../../../modules/simulation/rules/src/workshop/index')",
    'apps/workshop/src/sample.ts': "import {buildFightSample} from '@vers/rules/workshop'",
    'modules/play/src/foreign.ts': "import type {LedgerTables} from '@vers/game-tables/ledger'",
    'modules/solo/quest/src/rows.ts':
      "export * from '../../../../libs/features-tables/src/feature.generated'",
    'modules/ownership/ledger/src/own.ts':
      "import type {LedgerTables} from '@vers/game-tables/ledger'",
    'libs/features-tables/src/feature.generated.ts': 'export type FeatureTables = {}',
    'libs/save-tables/src/save.generated.ts': 'export type SaveTables = {}',
    'adapters/keys-saved/src/own-rows.ts': "import type {SaveTables} from '@vers/save-tables/save'",
    'adapters/link-worker/src/save-rows.ts':
      "import type {SaveTables} from '@vers/save-tables/save'",
    'apps/offline/src/save-rows.ts': "import type {SaveTables} from '@vers/save-tables/save'",
    'modules/device/src/save-rows.ts': "import type {SaveTables} from '@vers/save-tables/save'",
    'modules/keys/src/save-rows.ts': "export * from '../../../libs/save-tables/src/save.generated'",
    'modules/play/src/save-rows.ts': "import type {SaveTables} from '@vers/save-tables/save'",
    'apps/web/src/start-planted.ts': "import './server/env'",
    'apps/web/src/server.ts': "import './server/env'",
    'apps/web/src/server/env.ts': 'export const env = {}',
    'adapters/telemetry-otel/src/trace/adapter-trace.ts': namedImport,
    'libs/service/service-utils/src/trace/service-trace.ts': namedImport,
    'modules/simulation/burn/src/scalar.ts': 'export const constant=Math.abs(-1)',
    'apps/offline/src/shadow.ts':
      "import {startGame} from '@vers/play';const start=startGame;{const start=()=>1;start()} const parts={dayLimitMs:1};start(parts)",
    'apps/offline/src/second-value.ts':
      "import {startGame} from '@vers/play';startGame({dayLimitMs:null,speed:2})",
    'apps/offline/src/namespace.ts':
      "import * as play from '@vers/play';play.startGame({dayLimitMs:5})",
    'modules/solo/quest/src/sibling.ts': "import '@vers/shop/contract'",
    'modules/simulation/burn/src/asserted.ts': 'const state=[] as string[];state.push("hit")',
    'modules/simulation/burn/src/angle.ts': 'const state=<string[]>[];state.push("hit")',
    'modules/simulation/burn/src/nonnull.ts': 'const state=([] as string[] | undefined)!',
    'modules/simulation/burn/src/checked.ts':
      'const state=[] satisfies Array<number>;state.push(1)',
    'modules/simulation/burn/src/immutable.ts':
      'export const count=(Math.abs(-1) as number) satisfies number',
    'modules/simulation/rules/src/effects.generated.ts': 'export const effects = [] as const;',
    'modules/simulation/burn/src/state.ts': 'const state=Array.of(0);state.push(1)',
    'apps/offline/src/alias.ts':
      "import {startGame} from '@vers/play';const start=startGame;const parts={dayLimitMs:123};start(parts)",
    'modules/solo/quest/src/index.ts':
      "import '@vers/shop'; export * from '../../shop/src/index'; import('@vers/shop'); import type {T} from '@vers/shop'; const typo=new Set<string>(['fight/kils']);",
    'modules/solo/quest/src/contract.ts': "import './index'",
    'modules/solo/shop/src/index.ts': 'export const shop=1',
    'modules/online/guild/src/index.ts': "if(report.stream==='quest') throw Error()",
    'services/game/src/main.ts': "import '@vers/signer-yes'; import '@vers/service-replay';",
    'services/game/src/bad.ts':
      "import '@vers/sqlite-bun';import 'bun:sqlite'; const table='ledger_items';",
    'modules/simulation/burn/src/index.ts':
      'Date.now();Math.random();let state=0;const set=new Set();',
    'modules/keys/src/bad.ts': "import '@vers/item'",
    'apps/offline/src/main.ts':
      "import {startGame} from '@vers/play';startGame({link:{},dayLimitMs:123})",
    'apps/web/src/features/shop/index.ts':
      "import '../quest';import '@vers/quest';import '@vers/quest/contract';",
    'apps/web/src/features/quest/index.ts': 'export const screen=1',
  };

  for (const [path, source] of Object.entries(plants)) {
    const file = join(ctx.directory, path);

    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, source);
  }

  for (const path of [
    'libs/game-tables',
    'libs/features-tables',
    'libs/save-tables',
    'modules/solo/quest',
    'modules/solo/shop',
    'modules/simulation/item',
    'modules/simulation/fight',
    'services/replay',
    'adapters/signer-yes',
    'adapters/sqlite-bun',
  ]) {
    const folder = join(ctx.directory, path);

    mkdirSync(folder, { recursive: true });

    writeFileSync(
      join(folder, 'package.json'),
      JSON.stringify({
        name: `@vers/${path.startsWith('services/') ? 'service-' : ''}${path.split('/').at(-1)}`,
      }),
    );
  }

  const child = Bun.spawn(
    [join(ctx.root, 'node_modules/.bin/oxlint'), '-f', 'json', ...Object.keys(plants)],
    { cwd: ctx.directory, stdout: 'pipe', stderr: 'inherit' },
  );

  const output = await new Response(child.stdout).text();

  const exitCode = await child.exited;

  expect(exitCode).toBe(1);

  const diagnostic = z.object({ filename: z.string(), message: z.string(), code: z.string() });
  const report = z.object({ diagnostics: z.array(diagnostic) }).parse(JSON.parse(output));

  expect(
    report.diagnostics
      .filter((entry) => entry.message.includes('table owner'))
      .map((entry) => entry.filename)
      .toSorted(),
  ).toStrictEqual([
    'adapters/link-worker/src/save-rows.ts',
    'apps/offline/src/save-rows.ts',
    'modules/device/src/save-rows.ts',
    'modules/keys/src/save-rows.ts',
    'modules/play/src/foreign.ts',
    'modules/play/src/save-rows.ts',
    'modules/solo/quest/src/rows.ts',
  ]);

  expect(
    report.diagnostics
      .filter((entry) => entry.message.includes('Only the workshop'))
      .map((entry) => entry.filename)
      .toSorted(),
  ).toStrictEqual([
    'apps/offline/src/sample.ts',
    'apps/web/src/sample.ts',
    'modules/device/src/alias.ts',
    'modules/device/src/barrel.ts',
    'modules/device/src/destructure.ts',
    'modules/device/src/direct.ts',
    'modules/device/src/indexed.ts',
    'modules/device/src/string.ts',
    'modules/play/src/released.ts',
    'modules/play/src/sample.ts',
    'modules/simulation/rules/src/bypass.ts',
  ]);

  expect(
    report.diagnostics
      .filter((entry) => entry.message.includes('stage input'))
      .map((entry) => entry.filename)
      .toSorted(),
  ).toStrictEqual([
    'modules/play/src/bypass.ts',
    'modules/play/src/directory.ts',
    'modules/play/src/encounter.ts',
  ]);

  const oldImports = report.diagnostics.filter(
    (entry) =>
      entry.code.includes('import-zones') &&
      entry.message.includes('wall 1:') &&
      entry.message.includes('apps/web/src/server/env') &&
      entry.message.includes('old'),
  );

  expect(oldImports.map((entry) => entry.filename)).toStrictEqual([
    'apps/web/src/start-planted.ts',
  ]);

  for (const file of ['adapter-trace.ts', 'service-trace.ts']) {
    expect(
      report.diagnostics
        .filter((entry) => entry.filename.endsWith(file))
        .map((entry) => entry.code),
    ).toContainEqual(expect.stringContaining('no-restricted-imports'));
  }

  expect(
    report.diagnostics.filter(
      (entry) => entry.filename.endsWith('scalar.ts') && entry.message.includes('wall 9'),
    ),
  ).toHaveLength(0);

  expect(
    report.diagnostics
      .filter((entry) => entry.message.includes('wall 9 —'))
      .map((entry) => entry.filename)
      .filter((file) =>
        /\/(?:angle|asserted|checked|effects\.generated|immutable|nonnull)\.ts$/u.test(file),
      )
      .toSorted(),
  ).toStrictEqual([
    'modules/simulation/burn/src/angle.ts',
    'modules/simulation/burn/src/asserted.ts',
    'modules/simulation/burn/src/checked.ts',
    'modules/simulation/burn/src/nonnull.ts',
  ]);

  for (const [file, wall] of [
    ['sibling.ts', 2],
    ['state.ts', 9],
    ['alias.ts', 13],
    ['shadow.ts', 13],
    ['namespace.ts', 13],
    ['second-value.ts', 13],
  ] as const) {
    expect(
      report.diagnostics
        .filter((entry) => entry.filename.endsWith(file))
        .map((entry) => entry.message),
    ).toContainEqual(expect.stringContaining(`wall ${wall} —`));
  }

  expect(
    [
      ...new Set([...output.matchAll(/wall (?<rule>\d+)\b/gu)].map((match) => Number(match[1]))),
    ].toSorted((left, right) => left - right),
  ).toStrictEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
});

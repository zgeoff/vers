import { expect, onTestFinished, test } from 'bun:test';
import { cpSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { z } from 'zod';

function setupTest() {
  const root = resolve(import.meta.dir, '../../..');
  const directory = mkdtempSync(join(tmpdir(), 'vers-repo-lint-'));

  onTestFinished(() => {
    rmSync(directory, { recursive: true, force: true });
  });

  mkdirSync(join(directory, '.git'));
  symlinkSync(join(root, 'node_modules'), join(directory, 'node_modules'));

  for (const path of ['.oxlintrc.json', 'walls.json', 'scripts/src/lint']) {
    cpSync(join(root, path), join(directory, path), { recursive: true });
  }

  const write = (path: string, source: string) => {
    const file = join(directory, path);

    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, source);
  };

  return {
    write,
    readFaults: async (rule: string, plants: Record<string, string>) => {
      for (const [path, source] of Object.entries(plants)) {
        write(path, source);
      }

      const child = Bun.spawn(
        [join(root, 'node_modules/.bin/oxlint'), '-f', 'json', ...Object.keys(plants)],
        { cwd: directory, stdout: 'pipe', stderr: 'inherit' },
      );

      const output = await new Response(child.stdout).text();

      const diagnostic = z.object({ filename: z.string(), code: z.string() });
      const report = z.object({ diagnostics: z.array(diagnostic) });

      return report
        .parse(JSON.parse(output))
        .diagnostics.filter((entry) => entry.code.includes(rule))
        .map((entry) => entry.filename);
    },
  };
}

test('it refuses clocks, chance, waiting and shared state in the simulation', async () => {
  const ctx = setupTest();

  const files = await ctx.readFaults('deterministic-simulation', {
    'modules/simulation/burn/src/angle.ts': 'const state=<string[]>[];state.push("hit")',
    'modules/simulation/burn/src/asserted.ts': 'const state=[] as string[];state.push("hit")',
    'modules/simulation/burn/src/checked.ts': 'const state=[] satisfies Array<number>;',
    'modules/simulation/burn/src/clock.ts': 'export function read(){return Date.now()}',
    'modules/simulation/burn/src/mutable.ts': 'export let state=0',
    'modules/simulation/burn/src/nonnull.ts': 'const state=([] as string[] | undefined)!',
    'modules/simulation/burn/src/random.ts': 'export function roll(){return Math.random()}',
    'modules/simulation/burn/src/sorted.ts': 'export function sort(a:string[]){return a.sort()}',
    'modules/simulation/burn/src/waiting.ts': 'export async function wait(){}',
  });

  expect([...new Set(files)].toSorted()).toStrictEqual([
    'modules/simulation/burn/src/angle.ts',
    'modules/simulation/burn/src/asserted.ts',
    'modules/simulation/burn/src/checked.ts',
    'modules/simulation/burn/src/clock.ts',
    'modules/simulation/burn/src/mutable.ts',
    'modules/simulation/burn/src/nonnull.ts',
    'modules/simulation/burn/src/random.ts',
    'modules/simulation/burn/src/sorted.ts',
    'modules/simulation/burn/src/waiting.ts',
  ]);
});

test('it allows constants in the simulation, and clocks in its tests and in other modules', async () => {
  const ctx = setupTest();

  const files = await ctx.readFaults('deterministic-simulation', {
    'modules/simulation/burn/src/scalar.ts': 'export const constant=Math.abs(-1)',
    'modules/simulation/burn/src/immutable.ts':
      'export const count=(Math.abs(-1) as number) satisfies number',
    'modules/simulation/rules/src/effects.generated.ts': 'export const effects = [] as const;',
    'modules/simulation/burn/src/clock.test.ts': 'export function read(){return Date.now()}',
    'modules/play/src/clock.ts': 'export function read(){return Date.now()}',
  });

  expect(files).toStrictEqual([]);
});

test('it refuses examples and test packages outside tests', async () => {
  const ctx = setupTest();

  for (const path of ['testing/world', 'modules/solo/quest']) {
    ctx.write(`${path}/package.json`, JSON.stringify({ name: `@vers/${path.split('/').at(-1)}` }));
  }

  ctx.write('modules/solo/quest/src/examples.ts', 'export const examples=1');

  const files = await ctx.readFaults('import-zones', {
    'modules/play/src/bad.ts': "export * from '../../solo/quest/src/examples'",
    'services/game/src/bad.ts': "import '@vers/world'",
    'services/game/src/good.test.ts': "import '@vers/world'",
    'services/game/src/good.ts': "import '@vers/quest'",
  });

  expect(files.toSorted()).toStrictEqual(['modules/play/src/bad.ts', 'services/game/src/bad.ts']);
});

test('it requires a namespace import of AsyncLocalStorage in the trace packages', async () => {
  const ctx = setupTest();

  const source =
    "import { AsyncLocalStorage } from 'node:async_hooks'; export const storage = new AsyncLocalStorage();";

  const files = await ctx.readFaults('no-restricted-imports', {
    'adapters/telemetry-otel/src/trace/adapter-trace.ts': source,
    'libs/service/service-utils/src/trace/service-trace.ts': source,
  });

  expect(files.toSorted()).toStrictEqual([
    'adapters/telemetry-otel/src/trace/adapter-trace.ts',
    'libs/service/service-utils/src/trace/service-trace.ts',
  ]);
});

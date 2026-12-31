import { expect, onTestFinished, test } from 'bun:test';
import { cpSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { z } from 'zod';
import { readRulesPackages } from './read-rules-packages';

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
    'modules/effect-burn/src/angle.ts': 'const state=<string[]>[];state.push("hit")',
    'modules/effect-burn/src/asserted.ts': 'const state=[] as string[];state.push("hit")',
    'modules/effect-burn/src/checked.ts': 'const state=[] satisfies Array<number>;',
    'modules/effect-burn/src/clock.ts': 'export function read(){return Date.now()}',
    'modules/effect-burn/src/mutable.ts': 'export let state=0',
    'modules/effect-burn/src/nonnull.ts': 'const state=([] as string[] | undefined)!',
    'modules/effect-burn/src/random.ts': 'export function roll(){return Math.random()}',
    'modules/effect-burn/src/sorted.ts': 'export function sort(a:string[]){return a.sort()}',
    'modules/effect-burn/src/waiting.ts': 'export async function wait(){}',
  });

  expect([...new Set(files)].toSorted()).toStrictEqual([
    'modules/effect-burn/src/angle.ts',
    'modules/effect-burn/src/asserted.ts',
    'modules/effect-burn/src/checked.ts',
    'modules/effect-burn/src/clock.ts',
    'modules/effect-burn/src/mutable.ts',
    'modules/effect-burn/src/nonnull.ts',
    'modules/effect-burn/src/random.ts',
    'modules/effect-burn/src/sorted.ts',
    'modules/effect-burn/src/waiting.ts',
  ]);
});

test.each([
  ['a clock', 'deterministic-simulation', 'export const read = () => Date.now();'],
  ['chance', 'deterministic-simulation', 'export const roll = () => Math.random();'],
  ['unportable maths', 'no-unportable-math', 'export const raise = () => Math.exp(2);'],
])(
  'it refuses %s in every package that the rules file is built from',
  async (_mistake, rule, source) => {
    const ctx = setupTest();

    const packages = await readRulesPackages();

    const paths = packages.map((path) => `${path}/src/planted.ts`);

    const files = await ctx.readFaults(
      rule,
      Object.fromEntries(paths.map((path) => [path, source])),
    );

    expect(files.toSorted()).toStrictEqual(paths.toSorted());
  },
);

test('it allows constants in the simulation, and clocks in its tests and in other modules', async () => {
  const ctx = setupTest();

  const files = await ctx.readFaults('deterministic-simulation', {
    'modules/effect-burn/src/scalar.ts': 'export const constant=Math.abs(-1)',
    'modules/effect-burn/src/immutable.ts':
      'export const count=(Math.abs(-1) as number) satisfies number',
    'modules/rules/src/effects.generated.ts': 'export const effects = [] as const;',
    'modules/effect-burn/src/clock.test.ts': 'export function read(){return Date.now()}',
    'modules/play/src/clock.ts': 'export function read(){return Date.now()}',
  });

  expect(files).toStrictEqual([]);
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

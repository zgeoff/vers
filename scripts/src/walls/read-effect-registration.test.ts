import { expect, test } from 'bun:test';
import { buildLists } from './build-lists';
import { readEffectRegistration } from './read-effect-registration';

function setupTest() {
  const rules = 'modules/simulation/rules/package.json';
  const stats = 'modules/simulation/stats/src/names.generated.ts';
  const list = 'modules/simulation/rules/src/effects.generated.ts';
  const folder = 'modules/simulation/effect-flame';
  const entry = `${folder}/src/index.ts`;
  const pkg = `${folder}/package.json`;

  const manifest =
    '{"name":"@vers/rules","dependencies":{"@vers/effect-flame":"workspace:*","@vers/fight":"workspace:*"}}';

  const files = new Map([
    [stats, "export type StatName = 'fight/damage' | 'fight/life' | 'flame/power';\n"],
    [rules, manifest],
    [
      list,
      "import { createFlame } from '@vers/effect-flame';\n\nexport function createEffects() {\n  return [createFlame()];\n}\n",
    ],
    [pkg, '{"name":"@vers/effect-flame","exports":{".":"./src/index.ts"}}'],
    [
      entry,
      "import { defineEffect } from '@vers/fight'; export function createFlame() { return defineEffect({ id: 'flame', stats: ['flame/power'], start: 0, react: () => null }); }",
    ],
  ]);

  return {
    files,
    paths: { rules, stats, list, entry, pkg },
    manifest,
    read: () => readEffectRegistration([folder], (path) => files.get(path)),
  };
}

test('it generates the same stat names for item readers and StatName', () => {
  const lists = buildLists({ features: [], screens: [], retired: [], faucets: {} });
  const names = Object.entries(lists).find(([path]) => path.endsWith('/stat-names.generated.ts'));

  expect(names?.[1]).toContain('export const statNames');

  expect(names?.[1].match(/"[^"]+"/gu)).toStrictEqual(
    lists['modules/simulation/stats/src/names.generated.ts'].match(/"[^"]+"/gu),
  );
});

test('it reads the effects of an exact generated registration', async () => {
  const ctx = setupTest();

  const registration = await ctx.read();

  expect(registration).toStrictEqual({ names: ['flame'], manifest: ctx.manifest });
});

test.each([
  { where: 'before the import', at: 'import {' },
  { where: 'before the factory', at: 'export function' },
])('it reads an effect that exports another value $where', async (row) => {
  const ctx = setupTest();
  const source = ctx.files.get(ctx.paths.entry);

  ctx.files.set(ctx.paths.entry, `${source?.replace(row.at, `export const heat = 1; ${row.at}`)}`);

  const registration = await ctx.read();

  expect(registration).toStrictEqual({ names: ['flame'], manifest: ctx.manifest });
});

test.each([
  {
    reason: 'a wrong version',
    file: 'rules',
    value: '{"name":"@vers/rules","dependencies":{"@vers/effect-flame":"workspace:^"}}',
  },
  {
    reason: 'a duplicate key',
    file: 'rules',
    value:
      '{"name":"@vers/rules","dependencies":{"@vers/effect-flame":"1","@vers/effect-flame":"workspace:*"}}',
  },
  {
    reason: 'a missing dependency',
    file: 'rules',
    value: '{"name":"@vers/rules","dependencies":{"@vers/fight":"workspace:*"}}',
  },
  { reason: 'invalid JSON', file: 'rules', value: '{' },
  {
    reason: 'a stale effect list',
    file: 'list',
    value: 'export function createEffects() {\n  return [];\n}\n',
  },
  {
    reason: 'stale stat names',
    file: 'stats',
    value: "export type StatName = 'fight/damage' | 'fight/life' | 'flame/old';\n",
  },
  {
    reason: 'a package not named by its folder',
    file: 'pkg',
    value: '{"name":"@vers/other","exports":{".":"./src/index.ts"}}',
  },
  {
    reason: 'a factory the list does not import',
    file: 'entry',
    value: 'export function createOther() {}',
  },
  {
    reason: 'a factory that can return a second effect',
    file: 'entry',
    value: `
      import { defineEffect } from '@vers/fight';
      export function createFlame() {
        return defineEffect({ id: 'flame', stats: ['flame/power'], start: 0, react: () => null })
          && defineEffect({ id: 'flame', stats: ['flame/other'], start: 0, react: () => null });
      }
    `,
  },
] as const)('it reads no registration from $reason', async (row) => {
  const ctx = setupTest();

  ctx.files.set(ctx.paths[row.file], row.value);

  const registration = await ctx.read();

  expect(registration).toBeNull();
});

test('it reads no registration from a folder with no entry file', async () => {
  const ctx = setupTest();

  ctx.files.delete(ctx.paths.entry);

  const registration = await ctx.read();

  expect(registration).toBeNull();
});

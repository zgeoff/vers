import { expect, test } from 'bun:test';
import { buildLists } from './build-lists';
import { compareCore } from './compare-core';
import { readEffectRegistration } from './read-effect-registration';

test('it generates the same stat names for item readers and StatName', () => {
  const lists = buildLists({ features: [], screens: [], retired: [], faucets: {} });
  const names = Object.entries(lists).find(([path]) => path.endsWith('/stat-names.generated.ts'));

  expect(names?.[1]).toContain('export const statNames');

  expect(names?.[1].match(/"[^"]+"/gu)).toStrictEqual(
    lists['modules/simulation/stats/src/names.generated.ts'].match(/"[^"]+"/gu),
  );
});

function setupTest() {
  const rules = 'modules/simulation/rules/package.json';
  const stats = 'modules/simulation/stats/src/names.generated.ts';
  const list = 'modules/simulation/rules/src/effects.generated.ts';
  const folder = 'modules/simulation/flame';
  const entry = `${folder}/src/index.ts`;
  const pkg = `${folder}/package.json`;

  const state = {
    core: ['modules/simulation/rules', 'modules/simulation/fight'],
    old: [],
    carried: [],
    outside: [],
    types: {},
    offline: null,
  };

  const before = new Map([
    [stats, "export type StatName = 'fight/damage' | 'fight/life';\n"],
    [rules, '{"name":"@vers/rules","dependencies":{"@vers/fight":"workspace:*"}}'],
    [list, 'export function createEffects() {\n  return [];\n}\n'],
  ]);

  const after = new Map([
    [stats, "export type StatName = 'fight/damage' | 'fight/life' | 'flame/power';\n"],
    [
      rules,
      '{"name":"@vers/rules","dependencies":{"@vers/fight":"workspace:*","@vers/flame":"workspace:*"}}',
    ],
    [
      list,
      "import { createFlame } from '@vers/flame';\n\nexport function createEffects() {\n  return [createFlame()];\n}\n",
    ],
    [pkg, '{"name":"@vers/flame","exports":{".":"./src/index.ts"}}'],
    [
      entry,
      "import { defineEffect } from '@vers/fight'; export function createFlame() { return defineEffect({ id: 'flame', stats: ['flame/power'], start: 0, react: () => null }); }",
    ],
  ]);

  const folders = (files: Map<string, string>) =>
    [...files.keys()].some((path) => path.startsWith(`${folder}/`)) ? [folder] : [];

  const compare = async (
    base: Map<string, string>,
    head: Map<string, string>,
    edits: Array<string>,
  ) => {
    const changed = [...new Set([...base.keys(), ...head.keys()])].filter(
      (path) => base.get(path) !== head.get(path),
    );

    const added = changed.filter((path) => !base.has(path));

    const was = await readEffectRegistration(folders(base), (path) => base.get(path));
    const now = await readEffectRegistration(folders(head), (path) => head.get(path));

    return compareCore(state, state, {
      changed: [...changed, ...edits],
      added,
      registration: { was, now },
    });
  };

  return { before, after, rules, list, stats, pkg, entry, compare };
}

test('it accepts the exact generated registration when a folder joins', async () => {
  const ctx = setupTest();

  const result = await ctx.compare(ctx.before, ctx.after, []);

  expect(result).toStrictEqual({ kind: 'not-core' });
});

test('it accepts only the matching removal when a folder leaves', async () => {
  const ctx = setupTest();

  const result = await ctx.compare(ctx.after, ctx.before, []);

  expect(result).toStrictEqual({ kind: 'not-core' });
});

test.each([
  {
    reason: 'wrong version',
    value:
      '{"name":"@vers/rules","dependencies":{"@vers/fight":"workspace:*","@vers/flame":"workspace:^"}}',
  },
  {
    reason: 'unrelated dependency',
    value:
      '{"name":"@vers/rules","dependencies":{"@vers/fight":"workspace:*","@vers/flame":"workspace:*","@vers/keys":"workspace:*"}}',
  },
  {
    reason: 'removed dependency',
    value: '{"name":"@vers/rules","dependencies":{"@vers/flame":"workspace:*"}}',
  },
  {
    reason: 'unrelated script',
    value:
      '{"name":"@vers/rules","dependencies":{"@vers/fight":"workspace:*","@vers/flame":"workspace:*"},"scripts":{"test":"bun test"}}',
  },
  {
    reason: 'duplicate key',
    value:
      '{"name":"@vers/rules","dependencies":{"@vers/fight":"workspace:*","@vers/flame":"1","@vers/flame":"workspace:*"}}',
  },
  {
    reason: 'missing dependency',
    value: '{"name":"@vers/rules","dependencies":{"@vers/fight":"workspace:*"}}',
  },
  { reason: 'invalid JSON', value: '{' },
])('it requires clearance for $reason', async (scenario) => {
  const ctx = setupTest();

  ctx.after.set(ctx.rules, scenario.value);

  const result = await ctx.compare(ctx.before, ctx.after, []);

  expect(result).toStrictEqual({
    kind: 'core',
    lines: [],
    newFeatureFiles: [ctx.pkg, ctx.entry],
  });
});

test('it refuses stale registration in the base of a removal', async () => {
  const ctx = setupTest();

  ctx.after.set(ctx.list, 'export function createEffects() {\n  return [];\n}\n');

  const result = await ctx.compare(ctx.after, ctx.before, []);

  expect(result).toStrictEqual({
    kind: 'core',
    lines: [],
    newFeatureFiles: [],
  });
});

test('it refuses a stale list even with the exact manifest delta', async () => {
  const ctx = setupTest();

  ctx.after.set(ctx.list, 'export function createEffects() {\n  return [];\n}\n');

  const result = await ctx.compare(ctx.before, ctx.after, []);

  expect(result).toStrictEqual({
    kind: 'core',
    lines: [],
    newFeatureFiles: [ctx.pkg, ctx.entry],
  });
});

test('it refuses an unrelated implementation edit in the same change', async () => {
  const ctx = setupTest();

  const result = await ctx.compare(ctx.before, ctx.after, [
    'modules/simulation/fight/src/index.ts',
  ]);

  expect(result).toStrictEqual({ kind: 'core', lines: [], newFeatureFiles: [ctx.pkg, ctx.entry] });
});

test('it refuses to infer a folder from a manifest and a matching generated import', async () => {
  const ctx = setupTest();

  ctx.after.delete(ctx.entry);

  const result = await ctx.compare(ctx.before, ctx.after, []);

  expect(result).toStrictEqual({
    kind: 'core',
    lines: [],
    newFeatureFiles: [ctx.pkg],
  });
});

test('it requires the package named by the folder', async () => {
  const ctx = setupTest();

  ctx.after.set(ctx.pkg, '{"name":"@vers/other","exports":{".":"./src/index.ts"}}');

  const result = await ctx.compare(ctx.before, ctx.after, []);

  expect(result).toStrictEqual({
    kind: 'core',
    lines: [],
    newFeatureFiles: [ctx.pkg, ctx.entry],
  });
});

test('it refuses removal when the dependency remains', async () => {
  const ctx = setupTest();

  ctx.before.set(
    ctx.rules,
    '{"name":"@vers/rules","dependencies":{"@vers/fight":"workspace:*","@vers/flame":"workspace:*"}}',
  );

  const result = await ctx.compare(ctx.after, ctx.before, []);

  expect(result).toStrictEqual({
    kind: 'core',
    lines: [],
    newFeatureFiles: [],
  });
});

test('it requires the factory imported by the list', async () => {
  const ctx = setupTest();

  ctx.after.set(ctx.entry, 'export function createOther() {}');

  const result = await ctx.compare(ctx.before, ctx.after, []);

  expect(result).toStrictEqual({ kind: 'core', lines: [], newFeatureFiles: [ctx.pkg, ctx.entry] });
});

test('it refuses a manifest change without an inventory change', async () => {
  const ctx = setupTest();

  const changed = new Map([
    ...ctx.before,
    [
      ctx.rules,
      '{"name":"@vers/rules","dependencies":{"@vers/fight":"workspace:*","@vers/flame":"workspace:*"}}',
    ],
  ]);

  const result = await ctx.compare(ctx.before, changed, []);

  expect(result).toStrictEqual({ kind: 'core', lines: [], newFeatureFiles: [] });
});

test('it refuses changes to an unrelated dependency during removal', async () => {
  const ctx = setupTest();

  ctx.before.set(ctx.rules, '{"name":"@vers/rules","dependencies":{"@vers/fight":"workspace:^"}}');

  const result = await ctx.compare(ctx.after, ctx.before, []);

  expect(result).toStrictEqual({ kind: 'core', lines: [], newFeatureFiles: [] });
});

test.each(['addition', 'removal'])('it refuses stale stat names on %s', async (direction) => {
  const ctx = setupTest();

  ctx.after.set(ctx.stats, "export type StatName = 'fight/damage' | 'fight/life' | 'flame/old';\n");

  const result =
    direction === 'addition'
      ? await ctx.compare(ctx.before, ctx.after, [])
      : await ctx.compare(ctx.after, ctx.before, []);

  expect(result.kind).toBe('core');
});

test('it refuses a factory that can return a different effect after the first call', async () => {
  const ctx = setupTest();

  ctx.after.set(
    ctx.entry,
    `
    import { defineEffect } from '@vers/fight';
    export function createFlame() {
      return defineEffect({ id: 'flame', stats: ['flame/power'], start: 0, react: () => null })
        && defineEffect({ id: 'flame', stats: ['flame/other'], start: 0, react: () => null });
    }
  `,
  );

  const result = await ctx.compare(ctx.before, ctx.after, []);

  expect(result.kind).toBe('core');
});

import { expect, test } from 'bun:test';
import { join } from 'node:path';
import { compareCore } from './compare-core';

test('it asks the owner about additions and reports a mixed feature change', () => {
  const before = {
    core: ['libs/item'],
    old: [],
    carried: [],
    outside: [],
    types: {},
    offline: null,
  };

  const types = {
    'item/Item.extra?': 'string',
    'ledger/Move[burn]': 'Burn',
    'fight/FightEvent[hit].kind': 'hit',
    'ledger/Term[loan].kind': 'loan',
    'item/Affix.field': 'number',
    'play/GameParts.port': 'Port',
  };

  const file = 'modules/solo/quest/src/index.ts';
  const change = compareCore(before, { ...before, types }, { changed: [], added: [file] });

  expect(change).toStrictEqual({
    kind: 'core',
    newFeatureFiles: [file],
    lines: Object.entries(types).map(([path, value]) => ({
      path,
      was: null,
      is: value,
      asks: 'owner',
    })),
  });
});

test('it sends a change that can relax a check to the owner', () => {
  const state = {
    core: ['modules/play'],
    old: [],
    carried: [],
    outside: [],
    types: {},
    offline: null,
  };

  const change = compareCore(state, state, {
    changed: ['scripts/src/walls/check-walls.ts'],
    added: [],
  });

  expect(change).toMatchObject({
    kind: 'core',
    lines: [{ asks: 'owner', path: 'scripts/src/walls/check-walls.ts' }],
  });
});

test.each([
  { edit: 'reassigning save.db', from: "'save.db': ['device']", to: "'save.db': ['play']" },
  { edit: 'dropping the save shape', from: '  save: saveShape,\n', to: '' },
])('it asks the owner when $edit is the only change', async (scenario) => {
  const path = 'scripts/src/walls/constants.ts';

  const was = await Bun.file(join(import.meta.dir, '../../..', path)).text();

  const is = was.replace(scenario.from, scenario.to);

  expect(is).not.toBe(was);

  const state = { core: [], old: [], outside: [], carried: [], types: {}, offline: null };

  const change = compareCore(state, state, {
    changed: [path],
    added: [],
    enforcement: { [path]: { was, is } },
  });

  expect(change).toStrictEqual({
    kind: 'core',
    newFeatureFiles: [],
    lines: [{ path, was: 'previous rule', is: 'review enforcement', asks: 'owner' }],
  });
});

test('it distinguishes removing a workflow check from adding enforcement', () => {
  const state = {
    core: ['modules/play'],
    old: [],
    carried: [],
    outside: [],
    types: {},
    offline: null,
  };

  const workflow = '.github/ci.yml';
  const config = '.oxlintrc.json';

  const result = compareCore(state, state, {
    changed: [workflow, config],
    added: [],
    enforcement: {
      [workflow]: { was: 'checks:\n  - bun run walls', is: 'checks: []' },
      [config]: { was: '{//comment\n"rules":{}}', is: '{"rules":{"vers/walls":"error"}}' },
    },
  });

  expect(result).toMatchObject({
    kind: 'core',
    lines: [
      { path: workflow, asks: 'owner' },
      { path: config, asks: 'overseer' },
    ],
  });
});

test('it treats a workflow as core even when no check changes', () => {
  const path = '.github/workflows/main.yml';
  const state = { core: [], old: [], outside: [], carried: [], types: {}, offline: null };

  const change = compareCore(state, state, {
    changed: [path],
    added: [],
    enforcement: { [path]: { was: 'name: old', is: 'name: new' } },
  });

  expect(change).toMatchObject({ kind: 'core', newFeatureFiles: [] });
});

test('it asks the owner when a rule gains an exception', () => {
  const path = '.oxlintrc.json';
  const state = { core: [], old: [], outside: [], carried: [], types: {}, offline: null };

  const change = compareCore(state, state, {
    changed: [path],
    added: [],
    enforcement: { [path]: { was: '{"rules":{}}', is: '{"ignorePatterns":["modules/**"]}' } },
  });

  expect(change).toMatchObject({ kind: 'core', lines: [{ asks: 'owner', path }] });
});

test('it routes a disabled job and a strengthened rule to different reviewers', () => {
  const state = { core: [], old: [], outside: [], carried: [], types: {}, offline: null };
  const workflow = '.github/workflows/main.yml';
  const config = '.oxlintrc.json';
  const was = 'jobs:\n  walls:\n    steps:\n      - run: bun run walls';

  const result = compareCore(state, state, {
    changed: [workflow, config],
    added: [],
    enforcement: {
      [workflow]: { was, is: was.replace('steps:', 'if: false\n    steps:') },
      [config]: { was: '{"rules":{"vers/walls":"warn"}}', is: '{"rules":{"vers/walls":"error"}}' },
    },
  });

  expect(result).toMatchObject({
    kind: 'core',
    lines: [
      { path: workflow, asks: 'owner' },
      { path: config, asks: 'overseer' },
    ],
  });
});

test.each([
  {
    edit: 'remove push',
    header: 'name: Main\non:',
    lines: [
      {
        path: '.github/workflows/main.yml',
        was: 'previous rule',
        is: 'review enforcement',
        asks: 'owner',
      },
    ],
  },
  { edit: 'unchanged', header: 'name: Main\non:\n  push: { branches: [main] }', lines: [] },
  {
    edit: 'rename workflow',
    header: 'name: Main lint\non:\n  push: { branches: [main] }',
    lines: [],
  },
])('it checks workflow triggers for owner review ($edit)', (scenario) => {
  const path = '.github/workflows/main.yml';
  const state = { core: [], old: [], outside: [], carried: [], types: {}, offline: null };

  const rest = `  schedule:
    - cron: '23 3 * * *'
  workflow_dispatch:
jobs:
  walls:
    steps:
      - run: bun run walls`;

  const was = `name: Main\non:\n  push: { branches: [main] }\n${rest}`;
  const is = `${scenario.header}\n${rest}`;

  const change = compareCore(state, state, {
    changed: [path],
    added: [],
    enforcement: { [path]: { was, is } },
  });

  expect(change).toStrictEqual({
    kind: 'core',
    newFeatureFiles: [],
    lines: scenario.lines,
  });
});

test.each([
  {
    was: 'on: {push: {branches: [main], paths: [scripts/src/lint/**]}}',
    is: 'on: {push: {paths: [scripts/src/lint/**], branches: [main]}}',
  },
  {
    was: 'on: [push, workflow_dispatch]',
    is: 'on: {push: {}, workflow_dispatch: {}}',
  },
])('it ignores equivalent trigger syntax for $was', (scenario) => {
  const path = '.github/workflows/main.yml';
  const state = { core: [], old: [], outside: [], carried: [], types: {}, offline: null };

  const change = compareCore(state, state, {
    changed: [path],
    added: [],
    enforcement: { [path]: scenario },
  });

  expect(change).toStrictEqual({ kind: 'core', newFeatureFiles: [], lines: [] });
});

test('it ignores a display name with a quoted key', () => {
  const path = '.github/workflows/main.yml';
  const state = { core: [], old: [], outside: [], carried: [], types: {}, offline: null };

  const change = compareCore(state, state, {
    changed: [path],
    added: [],
    enforcement: { [path]: { was: '"name": Main', is: '"name": Main lint' } },
  });

  expect(change).toStrictEqual({ kind: 'core', newFeatureFiles: [], lines: [] });
});

test('it asks the owner when a step loses the walls command through a YAML alias', () => {
  const path = '.github/workflows/main.yml';
  const state = { core: [], old: [], outside: [], carried: [], types: {}, offline: null };

  const was =
    'name: &command bun run walls\non: push\njobs:\n  test:\n    steps:\n      - run: *command';

  const change = compareCore(state, state, {
    changed: [path],
    added: [],
    enforcement: { [path]: { was, is: was.replace('bun run walls', 'echo skipped') } },
  });

  expect(change).toStrictEqual({
    kind: 'core',
    newFeatureFiles: [],
    lines: [{ path, was: 'previous rule', is: 'review enforcement', asks: 'owner' }],
  });
});

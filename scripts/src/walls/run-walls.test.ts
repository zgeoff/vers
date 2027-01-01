import { expect, onTestFinished, test } from 'bun:test';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

function setupTest() {
  const root = mkdtempSync(join(tmpdir(), 'walls-cli-'));
  const repo = join(import.meta.dir, '../../..');

  onTestFinished(() => {
    rmSync(root, { recursive: true, force: true });
  });

  const write = (path: string, content: string) => {
    const file = join(root, path);

    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content);
  };

  const walls = {
    core: ['modules/play', 'modules/feature', 'modules/rules', 'modules/stats'],
    old: [],
    names: {},
  };

  write('walls.json', JSON.stringify(walls));
  write('modules/play/starting-content.json', '{"gear":{"slots":[{"id":"weapon"}]}}');

  for (const folder of walls.core) {
    write(
      `${folder}/package.json`,
      JSON.stringify({
        name: `@vers/${folder.split('/').at(-1)}`,
        exports: { '.': './src/index.ts' },
      }),
    );

    write(`${folder}/src/index.ts`, 'export {}');
  }

  for (const name of ['accounts', 'game', 'feature']) {
    write(`libs/${name}-contract/src/contract.ts`, 'export const contract = {};');
  }

  write(
    'tsconfig.foundation.json',
    JSON.stringify({
      compilerOptions: { strict: true, types: [], module: 'preserve', target: 'esnext' },
      include: ['modules', 'libs'],
    }),
  );

  for (const folder of [
    'modules/feature/src/registration',
    'apps/offline/src',
    'modules/game-client/src',
    'modules/fight/src/encounters/siege',
    'services/features/src',
    'services/game/src',
    'libs/report/src',
  ]) {
    mkdirSync(join(root, folder), { recursive: true });
  }

  const run = async (args: ReadonlyArray<string> = ['--write']) => {
    const cli = join(import.meta.dir, '../../../testing/foundation/src/walls.ts');

    const child = Bun.spawn([process.execPath, cli, ...args], {
      cwd: root,
      stderr: 'pipe',
    });

    const errors = await new Response(child.stderr).text();

    const code = await child.exited;

    return { code, errors };
  };

  return { root, repo, write, run };
}

test('it ignores the installed packages that a moved module leaves in its old folder', async () => {
  const ctx = setupTest();

  mkdirSync(join(ctx.root, 'modules/moved/node_modules'), { recursive: true });

  const result = await ctx.run();

  expect(result).toStrictEqual({ code: 0, errors: '' });
});

test('it refuses a screen whose feature is gone, and leaves other screen folders alone', async () => {
  const ctx = setupTest();

  await ctx.run();

  ctx.write('modules/game-client/src/fight/index.ts', 'export const plate = {};');

  const plain = await ctx.run([]);

  ctx.write('modules/game-client/src/old-shop/index.ts', 'export const screen = {};');

  const leftover = await ctx.run([]);

  expect(plain).toStrictEqual({ code: 0, errors: '' });

  expect(leftover).toStrictEqual({
    code: 1,
    errors: expect.stringContaining('modules/game-client/src/screens.generated.ts'),
  });
});

test('it lets a new feature take the name of a removed one, and counts the removal once', async () => {
  const ctx = setupTest();
  const removals = 'modules/feature/src/registration/removals.generated.ts';
  const read = () => readFileSync(join(ctx.root, removals), 'utf8');

  ctx.write(
    'services/game/src/faucets.generated.ts',
    'export const faucets = { stall: [] } as const;\n',
  );

  const first = await ctx.run();
  const second = await ctx.run();

  const removed = read();

  ctx.write('services/features/package.json', '{"name":"@vers/features"}');
  ctx.write('apps/offline/package.json', '{"name":"@vers/offline"}');
  ctx.write('modules/stall/package.json', '{"name":"@vers/stall"}');

  ctx.write(
    'modules/stall/src/index.ts',
    "export function createStall() { return { id: 'stall' }; }",
  );

  ctx.write('modules/stall/src/examples.ts', 'export const examples = [];');
  ctx.write('libs/stall-contract/src/contract.ts', 'export const contract = {};');

  const result = await ctx.run();

  const manifest = readFileSync(join(ctx.root, 'services/features/package.json'), 'utf8');

  expect(first).toStrictEqual({
    code: 0,
    errors: `Counted stall as removed, so the next release clears its rows. If it comes back, undo its count in ${removals}.\n`,
  });

  expect(second).toStrictEqual({ code: 0, errors: '' });
  expect(removed).toBe('export const removals = { stall: 1 } as const;\n');
  expect(read()).toBe(removed);
  expect(manifest).toBe('{"name":"@vers/features","dependencies":{"@vers/stall":"workspace:*"}}');

  expect(result).toStrictEqual({
    code: 1,
    errors: 'check 5 — stall needs an example that writes its own row.\n',
  });
});

test('it refuses a core name that walls.json does not list, and a call that takes anything', async () => {
  const ctx = setupTest();

  await ctx.run();

  ctx.write(
    'modules/play/src/index.ts',
    'export interface PlayerCalls { send: (input: { stuff: unknown }) => void }',
  );

  const result = await ctx.run([]);

  expect(result).toStrictEqual({
    code: 1,
    errors: `check 2 — @vers/play exports PlayerCalls, which walls.json doesn't list. Keep it inside the package, or list it with bun run walls --write.
check 3 — play/PlayerCalls.send.input.stuff takes state. Send choices and IDs only.
`,
  });
});

test('it refuses a core file that names a feature in a string', async () => {
  const ctx = setupTest();

  ctx.write('modules/stall/package.json', '{"name":"@vers/stall"}');

  ctx.write(
    'modules/stall/src/index.ts',
    "export const createStall = () => ({ id: 'stall', tags: ['solo'] });",
  );

  ctx.write('services/features/package.json', '{"name":"@vers/features"}');
  ctx.write('apps/offline/package.json', '{"name":"@vers/offline"}');
  ctx.write('libs/stall-contract/src/contract.ts', 'export const contract = {};');
  ctx.write('modules/play/src/pay.ts', "export const isPaid = (name: string) => name === 'stall';");

  const result = await ctx.run();

  expect(result).toStrictEqual({
    code: 1,
    errors:
      'check 10 — modules/play/src/pay.ts names stall. Find it through its generated list, or move the code into its own folder.\n',
  });
});

test('it refuses a game client file that names a kind of fight', async () => {
  const ctx = setupTest();

  ctx.write(
    'modules/game-client/src/fight/end.ts',
    "export const held = (k: string) => k === 'siege';",
  );

  const result = await ctx.run();

  expect(result).toStrictEqual({
    code: 1,
    errors: expect.stringContaining('modules/game-client/src/fight/end.ts names siege.'),
  });
});

test('it plays a planted effect example and refuses an effect and stat that change nothing', async () => {
  const ctx = setupTest();
  const folder = 'modules/effect-flame';

  mkdirSync(join(ctx.root, 'node_modules/@vers'), { recursive: true });
  symlinkSync(join(ctx.repo, 'modules/fight'), join(ctx.root, 'node_modules/@vers/fight'));

  ctx.write(
    `${folder}/package.json`,
    JSON.stringify({
      name: '@vers/effect-flame',
      exports: { '.': './src/index.ts' },
      dependencies: { '@vers/fight': 'workspace:*' },
    }),
  );

  ctx.write(
    `${folder}/src/index.ts`,
    `
    import { defineEffect } from '@vers/fight';
    export function createFlame() { return defineEffect({
      id: 'flame', stats: ['flame/power'], start: 0, react: () => null,
    }); }
  `,
  );

  ctx.write(
    `${folder}/src/examples.ts`,
    `
    import { buildExampleFight } from '@vers/fight';
    export function examples() { return [buildExampleFight({
      name: 'cold', avatar: [{ stat: 'flame/power', amount: 1 }],
      encounter: { kind: 'waves', groups:[[{ kind: 'wolf', lines: [] }]] },
    })]; }
  `,
  );

  const result = await ctx.run();

  const manifest = readFileSync(join(ctx.root, 'modules/rules/package.json'), 'utf8');

  expect(JSON.parse(manifest)).toStrictEqual({
    name: '@vers/rules',
    exports: { '.': './src/index.ts' },
    dependencies: { '@vers/effect-flame': 'workspace:*' },
  });

  const list = readFileSync(join(ctx.root, 'modules/rules/src/effects.generated.ts'), 'utf8');

  expect(list).toBe(
    "import { createFlame } from '@vers/effect-flame';\n\nexport function createEffects() {\n  return [createFlame()];\n}\n",
  );

  const unused = [
    'check 5 — flame needs an example whose end or length changes without it.',
    'check 5 — flame needs an example whose end or length changes with flame/power at zero.',
  ];

  expect(result).toStrictEqual({ code: 1, errors: `${unused.join('\n')}\n` });

  ctx.write('modules/rules/package.json', '{"name":"@vers/rules","dependencies":{}}');

  const missing = await ctx.run([]);

  const stale = 'check 1 — modules/rules/package.json is stale. Run bun run walls --write.';

  expect(missing).toStrictEqual({ code: 1, errors: `${[stale, ...unused].join('\n')}\n` });

  ctx.write(
    'modules/rules/package.json',
    '{"name":"@vers/rules","dependencies":{"@vers/effect-flame":"workspace:^"}}',
  );

  const wrong = await ctx.run([]);

  const refused =
    'check 1 — Sort the dependencies of modules/rules/package.json, and give each feature and effect workspace:*.';

  expect(wrong).toStrictEqual({ code: 1, errors: `${[refused, ...unused].join('\n')}\n` });
});

test.each([
  { name: 'overkill', damage: [45_000, 50_000], enemies: 1 },
  { name: 'middle swap', damage: [0, 100_000, 20_000, 100_000, 0], enemies: 2 },
])('it keeps active effects in ID order for $name', async (row) => {
  const ctx = setupTest();
  const names = ['alpha', 'beta', 'charlie', 'delta', 'echo'];
  const lines = row.damage.map((amount, index) => ({ stat: `${names[index]}/damage`, amount }));

  const wave = Array.from({ length: row.enemies }, () => ({
    kind: 'wolf',
    lines: [{ stat: 'fight/life', amount: -10_000 }],
  }));

  mkdirSync(join(ctx.root, 'node_modules/@vers'), { recursive: true });
  symlinkSync(join(ctx.repo, 'modules/fight'), join(ctx.root, 'node_modules/@vers/fight'));

  ctx.write('testing/lines.ts', `export const lines = ${JSON.stringify(lines)};`);

  for (const name of names.slice(0, lines.length)) {
    const folder = `modules/effect-${name}`;

    ctx.write(
      `${folder}/package.json`,
      JSON.stringify({
        name: `@vers/effect-${name}`,
        dependencies: { '@vers/fight': 'workspace:*' },
      }),
    );

    ctx.write(
      `${folder}/src/index.ts`,
      `
      import { defineEffect } from '@vers/fight';
      export function create${name.charAt(0).toUpperCase()}${name.slice(1)}() {
        return defineEffect({
          id: '${name}', stats: ['${name}/damage'], start: 0,
          react(state, event, view) {
            if (view.self !== 'group-0-enemy-0') return null;
            if (event.kind === 'enemies-arrived') return { state, wakeAfterUs: 100 };
            if (event.kind !== 'woke') return null;
            const amountMilli = view.readStat('avatar-0', '${name}/damage');
            if (!amountMilli) return null;
            const to = amountMilli === 20000 ? 'group-0-enemy-1' : view.self;
            return { state, moves: [{ kind: 'hurt', by: view.self, to, amountMilli }] };
          },
        });
      }
    `,
    );

    ctx.write(
      `${folder}/src/examples.ts`,
      `
      import { buildExampleFight } from '@vers/fight';
      import { lines } from '../../../testing/lines';
      export function examples() {
        return [
          buildExampleFight({ name: 'alone', avatar: [{ stat: '${name}/damage', amount: 100000 }],
            encounter: { kind: 'waves', groups:[[{ kind: 'wolf', lines: [] }]] } }),
          buildExampleFight({ name: '${row.name}', avatar: lines,
            encounter: { kind: 'waves', groups:[${JSON.stringify(wave)}] } }),
        ];
      }
    `,
    );
  }

  const result = await ctx.run();

  expect(result).toStrictEqual({ code: 0, errors: '' });
});

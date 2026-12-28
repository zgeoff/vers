import { expect, onTestFinished, test } from 'bun:test';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, relative } from 'node:path';
import { z } from 'zod';

test('it reports every applicable check on a planted workspace', async () => {
  const root = mkdtempSync(join(tmpdir(), 'walls-cli-'));

  onTestFinished(() => {
    rmSync(root, { recursive: true, force: true });
  });

  const write = (path: string, content: string) => {
    const file = join(root, path);

    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content);
  };

  const feature = 'modules/solo/guild-and-market';
  const effect = 'modules/simulation/flame';
  const adapters = ['keys-saved', 'sqlite-browser', 'replay-trusting', 'link-worker', 'signer-yes'];

  write(
    'walls.json',
    JSON.stringify({
      core: ['modules/play'],
      old: [],
      outside: [],
      carried: [],
      types: {},
      offline: { adapters, values: { dayLimitMs: null } },
    }),
  );

  write(
    'tsconfig.foundation.json',
    JSON.stringify({ compilerOptions: { strict: true, types: [] }, include: ['modules'] }),
  );

  for (const folder of ['modules/play', 'modules/accounts', 'modules/device', feature, effect]) {
    write(`${folder}/package.json`, JSON.stringify({ name: `@vers/${folder.split('/').at(-1)}` }));
  }

  write('modules/device/src/index.ts', 'export type SavedAvatar={inventory:string}');
  write('modules/accounts/src/index.ts', 'export interface PageCalls{}');

  write(
    'modules/play/src/index.ts',
    "import type {Wire} from 'undeclared';export interface PlayerCalls { send:(input:{payload:{inventory:string}})=>void }",
  );

  write(
    `${feature}/src/index.ts`,
    "export function createGuildAndMarket(){return { id:'guild-and-market',figures:['another/figure'],faucetPerDay:[] }}",
  );

  write(`${feature}/src/contract.ts`, 'export const contract={}');
  write(`${effect}/src/index.ts`, 'export const flame=1;export const hidden=2;');
  mkdirSync(join(root, 'modules/online'), { recursive: true });
  mkdirSync(join(root, 'apps/web/src/features/stray'), { recursive: true });

  const cli = join(import.meta.dir, '../../../testing/foundation/src/walls.ts');

  const child = Bun.spawn([process.execPath, cli], {
    cwd: root,
    stderr: 'pipe',
  });

  const errors = await new Response(child.stderr).text();

  const code = await child.exited;

  expect(code).toBe(1);

  const checks = [...errors.matchAll(/check (?<number>\d+) —/gu)].map((match) => Number(match[1]));

  expect([...new Set(checks)].toSorted((left, right) => left - right)).toStrictEqual([
    1, 2, 3, 4, 5, 6, 7, 8, 13,
  ]);

  expect(errors).toContain('undeclared');
  expect(errors).toContain('payload');
});

function setupTest() {
  const root = mkdtempSync(join(tmpdir(), 'walls-offline-'));
  const repo = join(import.meta.dir, '../../..');

  onTestFinished(() => {
    rmSync(root, { recursive: true, force: true });
  });

  const write = (path: string, content: string) => {
    const file = join(root, path);

    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content);
  };

  const adapters = ['keys-saved', 'sqlite-browser', 'replay-trusting', 'link-worker', 'signer-yes'];

  const walls = {
    core: [
      'modules/play',
      'modules/solo/feature',
      'modules/simulation/rules',
      'modules/simulation/stats',
    ],
    old: [],
    carried: [],
    outside: [],
    types: {},
    offline: { adapters, values: { dayLimitMs: null } },
  };

  write('walls.json', JSON.stringify(walls));

  write(
    'tsconfig.foundation.json',
    JSON.stringify({
      compilerOptions: {
        strict: true,
        types: [],
        module: 'preserve',
        target: 'esnext',
        skipLibCheck: true,
      },
      include: ['modules', 'apps/offline/src', 'libs'],
    }),
  );

  for (const folder of [...walls.core, 'modules/accounts', 'modules/device']) {
    write(`${folder}/package.json`, JSON.stringify({ name: `@vers/${folder.split('/').at(-1)}` }));
    write(`${folder}/src/index.ts`, 'export {}');
  }

  for (const folder of [
    'modules/online',
    'modules/solo/feature/src/registration',
    'apps/web/src/features',
    'apps/web/src/shared',
    'services/features/src',
    'services/game/src',
    'libs/report/src',
  ]) {
    mkdirSync(join(root, folder), { recursive: true });
  }

  for (const name of [...adapters, 'link-http']) {
    const path = `adapters/${name}`;

    for (const file of ['package.json', 'src/index.ts']) {
      write(`${path}/${file}`, readFileSync(join(repo, path, file), 'utf8'));
    }
  }

  for (const file of ['src/game-worker.ts', 'src/start-offline-game.ts', 'package.json']) {
    const path = `apps/offline/${file}`;

    write(path, readFileSync(join(repo, path), 'utf8'));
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

  return { root, repo, write, run, walls };
}

test('it plays a planted effect example and refuses an effect and stat that change nothing', async () => {
  const ctx = setupTest();
  const folder = 'modules/simulation/flame';

  mkdirSync(join(ctx.root, 'node_modules/@vers'), { recursive: true });

  symlinkSync(
    join(ctx.repo, 'modules/simulation/fight'),
    join(ctx.root, 'node_modules/@vers/fight'),
  );

  ctx.write(
    `${folder}/package.json`,
    JSON.stringify({
      name: '@vers/flame',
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
      waves: [[{ kind: 'wolf', lines: [] }]],
    })]; }
  `,
  );

  const result = await ctx.run();

  const manifest = readFileSync(join(ctx.root, 'modules/simulation/rules/package.json'), 'utf8');

  expect(JSON.parse(manifest)).toStrictEqual({
    name: '@vers/rules',
    dependencies: { '@vers/flame': 'workspace:*' },
  });

  const list = readFileSync(
    join(ctx.root, 'modules/simulation/rules/src/effects.generated.ts'),
    'utf8',
  );

  expect(list).toBe(
    "import { createFlame } from '@vers/flame';\n\nexport function createEffects() {\n  return [createFlame()];\n}\n",
  );

  expect(result.code).toBe(1);

  expect(result.errors).toContain(
    'check 10 — flame needs an example whose end or length changes without it.',
  );

  expect(result.errors).toContain(
    'check 10 — flame needs an example whose end or length changes with flame/power at zero.',
  );

  ctx.write('modules/simulation/rules/package.json', '{"name":"@vers/rules","dependencies":{}}');

  const missing = await ctx.run([]);

  expect(missing.errors).toContain('check 1 — modules/simulation/rules/package.json is stale.');

  expect(missing.errors).toContain(
    'check 5 — Declare @vers/flame for modules/simulation/rules/src/effects.generated.ts in package.json.',
  );

  ctx.write(
    'modules/simulation/rules/package.json',
    '{"name":"@vers/rules","dependencies":{"@vers/flame":"workspace:^","unexpected":"catalog:"}}',
  );

  const wrong = await ctx.run([]);

  expect(wrong.errors).toContain('check 1 — Expected workspace:* effect dependencies');
  expect(wrong.errors).toContain('check 5 — unexpected is outside the approved packages.');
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

  symlinkSync(
    join(ctx.repo, 'modules/simulation/fight'),
    join(ctx.root, 'node_modules/@vers/fight'),
  );

  for (const name of names.slice(0, lines.length)) {
    const folder = `modules/simulation/${name}`;

    ctx.write(
      `${folder}/package.json`,
      JSON.stringify({
        name: `@vers/${name}`,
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
            if (view.self !== 'wave-0-enemy-0') return null;
            if (event.kind === 'wave-started') return { state, wakeAfterUs: 100 };
            if (event.kind !== 'woke') return null;
            const amountMilli = view.readStat('avatar-0', '${name}/damage');
            if (!amountMilli) return null;
            const to = amountMilli === 20000 ? 'wave-0-enemy-1' : view.self;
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
      export function examples() {
        return [
          buildExampleFight({ name: 'alone', avatar: [{ stat: '${name}/damage', amount: 100000 }],
            waves: [[{ kind: 'wolf', lines: [] }]] }),
          buildExampleFight({ name: '${row.name}', avatar: ${JSON.stringify(lines)},
            waves: [${JSON.stringify(wave)}] }),
        ];
      }
    `,
    );
  }

  const result = await ctx.run();

  expect(result).toStrictEqual({ code: 0, errors: '' });
});

test('it accepts the five production offline imports and dayLimitMs alone', async () => {
  const ctx = setupTest();

  const result = await ctx.run();

  expect(result).toStrictEqual({ code: 0, errors: '' });
});

test('it limits the listed hash dependency to canonical JSON and rolls', async () => {
  const ctx = setupTest();

  ctx.write('walls.json', JSON.stringify({ ...ctx.walls, outside: ['@noble/hashes'] }));

  for (const path of ['libs/canonical-json', 'libs/rolls', 'modules/play']) {
    ctx.write(
      `${path}/package.json`,
      JSON.stringify({
        name: `@vers/${basename(path)}`,
        dependencies: { '@noble/hashes': 'catalog:' },
      }),
    );

    ctx.write(`${path}/src/index.ts`, 'export {}');
  }

  const result = await ctx.run();

  expect(result).toStrictEqual({
    code: 1,
    errors: 'check 5 — modules/play must use @vers/canonical-json or @vers/rolls for hashes.\n',
  });
});

test.each(['../../../adapters/link-http/src/index', '@vers/link-http'])(
  'it refuses a sixth offline adapter imported from %s',
  async (specifier) => {
    const ctx = setupTest();
    const path = 'apps/offline/package.json';
    const content = readFileSync(join(ctx.root, path), 'utf8');

    const manifest = z
      .looseObject({ dependencies: z.record(z.string(), z.string()) })
      .parse(JSON.parse(content));

    manifest.dependencies['@vers/link-http'] = 'workspace:*';

    ctx.write(path, JSON.stringify(manifest));
    ctx.write('apps/offline/src/main.ts', `import '${specifier}'`);

    const result = await ctx.run();

    expect(result).toStrictEqual({
      code: 1,
      errors: 'check 13 — Use exactly the five listed offline adapters.\n',
    });
  },
);

test('it refuses a second offline value under check 13', async () => {
  const ctx = setupTest();

  ctx.write(
    'walls.json',
    JSON.stringify({
      ...ctx.walls,
      offline: { ...ctx.walls.offline, values: { dayLimitMs: null, speed: 2 } },
    }),
  );

  const result = await ctx.run();

  expect(result).toStrictEqual({
    code: 1,
    errors: 'check 13 — Use only dayLimitMs: null as the offline value.\n',
  });
});

test('it refuses a nested pick of the real Item and accepts the real deliver input', async () => {
  const ctx = setupTest();
  const core = [...ctx.walls.core, 'modules/simulation/item', 'modules/simulation/chain'];

  ctx.write('walls.json', JSON.stringify({ ...ctx.walls, core }));

  mkdirSync(join(ctx.root, 'node_modules/@vers'), { recursive: true });

  for (const source of [
    'modules/play',
    'modules/simulation/item',
    'modules/simulation/chain',
    'libs/canonical-json',
  ]) {
    symlinkSync(join(ctx.repo, source), join(ctx.root, 'node_modules/@vers', basename(source)));
  }

  for (const name of ['item', 'chain']) {
    const folder = `modules/simulation/${name}`;

    ctx.write(
      `${folder}/package.json`,
      readFileSync(join(ctx.repo, folder, 'package.json'), 'utf8'),
    );

    const types = relative(join(ctx.root, folder, 'src'), join(ctx.repo, folder, 'src/types'));

    ctx.write(`${folder}/src/index.ts`, `export type * from '${types}'`);
  }

  ctx.write(
    'modules/play/package.json',
    JSON.stringify({ name: '@vers/play', dependencies: { '@vers/canonical-json': 'workspace:*' } }),
  );

  ctx.write('modules/play/src/index.ts', "export type {Json} from '@vers/canonical-json'");

  ctx.write(
    'modules/accounts/package.json',
    JSON.stringify({
      name: '@vers/accounts',
      dependencies: { '@vers/item': 'workspace:*', '@vers/play': 'workspace:*' },
    }),
  );

  ctx.write(
    'modules/accounts/src/index.ts',
    `
    import type {Item} from '@vers/item';
    import type {PlayerCalls} from '@vers/play/contract';
    type Offer = Pick<Item, 'base' | 'affixes'>;
    export interface PageCalls extends Pick<PlayerCalls, 'deliver'> {
      send(input:{payload:{offer:Offer}}):void;
    }
  `,
  );

  const result = await ctx.run();

  expect(result).toStrictEqual({
    code: 1,
    errors:
      'check 7 — accounts/PageCalls.send.input.payload.offer.affixes[] takes state. Send choices and IDs only.\n',
  });
});

test('it checks the rewritten effect list and still rejects undeclared type imports', async () => {
  const ctx = setupTest();
  const folder = 'modules/simulation/rules/src';

  ctx.write(`${folder}/effects.generated.ts`, "import { createFlame } from '@vers/flame';");
  ctx.write(`${folder}/index.ts`, "import type { Wire } from '@vers/flame';");

  const result = await ctx.run();

  expect(result).toStrictEqual({
    code: 1,
    errors:
      'check 5 — Declare @vers/flame for modules/simulation/rules/src/index.ts in package.json.\n',
  });
});

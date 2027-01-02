import { expect, onTestFinished, test } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { readRemovalOptions } from './read-removal-options';
import { runRemoval } from './run-removal';

function setupTest() {
  const root = mkdtempSync(join(tmpdir(), 'removal-test-'));

  onTestFinished(() => {
    rmSync(root, { recursive: true, force: true });
  });

  const write = (path: string, text: string) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  };

  const features = ['counter', 'counter-and-badge', 'badge'].map((name) => ({
    name,
    kind: 'solo' as const,
    exports: 1,
    figures: [],
    stats: [],
  }));

  const packages =
    '{"dependencies":{"@vers/badge":"workspace:*","@vers/counter":"workspace:*","@vers/counter-and-badge":"workspace:*"}}';

  for (const feature of features) {
    const name = feature.name;

    write(`modules/${name}/package.json`, JSON.stringify({ name: `@vers/${name}` }));
    write(`libs/${name}-contract/package.json`, JSON.stringify({ name: `@vers/${name}-contract` }));
    write(`modules/game-client/src/${name}/index.ts`, 'export const screen = {}');
  }

  write('services/features/package.json', packages);
  write('modules/local-game/package.json', packages);

  write(
    'modules/game-client/package.json',
    '{"dependencies":{"@vers/badge-contract":"workspace:*","@vers/counter-and-badge-contract":"workspace:*","@vers/counter-contract":"workspace:*"}}',
  );

  write(
    'testing/counter-suite/package.json',
    JSON.stringify({
      name: '@vers/counter-suite',
      dependencies: { '@vers/counter': 'workspace:*' },
    }),
  );

  write('testing/device-suite/e2e/counter/journey-count.test.ts', 'export {}');
  write('modules/play/starting-content.json', '{ "drops": ["counter/medal", "sword"] }');

  write(
    'adapters/counter-file/package.json',
    JSON.stringify({
      name: '@vers/counter-file',
      dependencies: { '@vers/counter': 'workspace:*' },
    }),
  );

  write('adapters/counter-other/package.json', JSON.stringify({ name: '@vers/counter-other' }));
  write('core.ts', 'export {}');
  write('apps/web/.gitignore', 'generated-output/\n');

  Bun.spawnSync(['git', 'init', '-q'], readRemovalOptions(root));
  Bun.spawnSync(['git', 'add', '.'], readRemovalOptions(root));

  const inventory = {
    features,
    screens: features.map((feature) => feature.name),
    removals: { former: 1 },
    faucets: { counter: [], 'counter-and-badge': [], badge: [] },
  };

  const prepareHook = (layout: string) => {
    const sandbox = mkdtempSync(join(root, 'removal-hook-'));
    const seed = join(sandbox, 'seed');
    const clone = join(sandbox, 'clone');
    const caller = join(sandbox, layout);

    const git = (cwd: string, ...args: Array<string>) => {
      const result = Bun.spawnSync(['git', '--no-optional-locks', ...args], {
        cwd,
        env: { PATH: process.env['PATH'], HOME: sandbox },
      });

      if (!result.success) {
        throw new Error(result.stderr.toString());
      }

      return result.stdout.toString().trim();
    };

    mkdirSync(seed);
    git(seed, 'init', '-q');
    writeFileSync(join(seed, 'tracked'), 'base');
    git(seed, 'add', 'tracked');

    git(
      seed,
      '-c',
      'user.name=Fixture',
      '-c',
      'user.email=test@example.invalid',
      'commit',
      '-qm',
      'seed',
    );

    git(sandbox, 'clone', '-q', seed, clone);
    git(clone, 'worktree', 'add', '--detach', join(sandbox, 'linked'), 'HEAD');

    const file = join(caller, 'tracked');

    writeFileSync(file, 'staged');
    git(caller, 'add', 'tracked');
    writeFileSync(file, 'unstaged');

    const directory = git(caller, 'rev-parse', '--absolute-git-dir');
    const common = join(clone, '.git');
    const excludes = join(sandbox, 'external-ignore');

    writeFileSync(excludes, 'unexpected.txt\n');

    writeFileSync(
      join(common, 'hooks/pre-push'),
      `#!/bin/sh
export GIT_ALLOW_PROTOCOL=file GIT_CONFIG_NOSYSTEM=1
export GIT_DIR="$1" GIT_INDEX_FILE="$1/index"
exec "$2" test "$3" -t 'it checks removal children|it rejects unexpected edits to unexpected.txt'
`,
      { mode: 0o755 },
    );

    const snapshot = () => ({
      index: readFileSync(join(directory, 'index')),
      config: readFileSync(join(common, 'config')),
      bare: git(caller, 'config', '--local', 'core.bare'),
      contents: readFileSync(file, 'utf8'),
      paths: git(caller, 'status', '--porcelain', '--untracked-files=all'),
    });

    const invoke = () =>
      git(
        caller,
        '-c',
        `core.excludesFile=${excludes}`,
        'hook',
        'run',
        'pre-push',
        '--',
        directory,
        process.execPath,
        join(import.meta.dir, 'run-removal.test.ts'),
      );

    return { snapshot, invoke };
  };

  const commit = () => {
    const options = readRemovalOptions(root);

    for (const args of [
      ['add', '.'],
      [
        '-c',
        'user.name=Fixture',
        '-c',
        'user.email=test@example.invalid',
        'commit',
        '-qm',
        'fixture',
      ],
    ]) {
      const result = Bun.spawnSync(['git', ...args], options);

      if (!result.success) {
        throw new Error(result.stderr.toString());
      }
    }
  };

  return { root, write, inventory, prepareHook, commit };
}

test('it removes only the feature and joint registration in a copy', async () => {
  const ctx = setupTest();

  const result = await runRemoval(ctx.root, ['counter'], ctx.inventory, (copy) => {
    expect(existsSync(join(copy, 'adapters/counter-file/package.json'))).toBe(false);
    expect(existsSync(join(copy, 'adapters/counter-other/package.json'))).toBe(true);

    const read = (path: string) => readFileSync(join(copy, path), 'utf8');

    expect(
      Bun.spawnSync(['git', 'rev-parse', '--show-toplevel'], readRemovalOptions(copy))
        .stdout.toString()
        .trim(),
    ).toBe(copy);

    expect(read('services/features/package.json')).toContain('@vers/badge');
    expect(read('services/features/package.json')).not.toContain('@vers/counter');
    expect(read('modules/local-game/package.json')).not.toContain('@vers/counter');
    expect(read('services/features/src/features.generated.ts')).not.toContain('createCounter');
    expect(read('modules/game-client/package.json')).not.toContain('@vers/counter');
    expect(read('modules/local-game/src/features.generated.ts')).not.toContain('counter');
    expect(read('services/features/src/features.generated.ts')).toContain('createBadge');
    expect(read('modules/game-client/src/screens.generated.ts')).not.toContain('counter');

    expect(read('modules/feature/src/registration/removals.generated.ts')).toContain(
      "{ counter: 1, 'counter-and-badge': 1, former: 1 }",
    );

    expect(read('modules/play/starting-content.json')).toBe('{ "drops": ["sword"] }\n');
    expect(existsSync(join(copy, 'testing/counter-suite/package.json'))).toBe(false);

    expect(existsSync(join(copy, 'testing/device-suite/e2e/counter/journey-count.test.ts'))).toBe(
      false,
    );

    expect(existsSync(join(copy, 'modules/game-client/src/counter/index.ts'))).toBe(false);
    expect(existsSync(join(copy, 'modules/counter-and-badge/package.json'))).toBe(false);
    expect(existsSync(join(copy, 'libs/counter-contract/package.json'))).toBe(false);
    expect(existsSync(join(copy, 'libs/badge-contract/package.json'))).toBe(true);

    return [];
  });

  expect(result).toStrictEqual([]);

  expect(readFileSync(join(ctx.root, 'modules/game-client/package.json'), 'utf8')).toContain(
    '@vers/counter',
  );
});

test.each([
  'modules/feature/src/registration/removals.generated.ts',
  'core.ts',
  'unrelated.ts',
  'unexpected.txt',
  'modules/game-client/src/screens.generated.ts',
  'services/features/package.json',
  'services/features/src/features.generated.ts',
  'services/game/src/faucets.generated.ts',
])('it rejects unexpected edits to %s', async (path) => {
  const ctx = setupTest();

  ctx.write('.git/info/exclude', 'unexpected.txt\n');

  const result = await runRemoval(ctx.root, ['counter'], ctx.inventory, (copy) => {
    mkdirSync(join(copy, 'apps/web/generated-output'));
    writeFileSync(join(copy, 'apps/web/generated-output/bundle.js'), 'ignored');
    writeFileSync(join(copy, path), 'unexpected');

    return [];
  });

  expect(result).toStrictEqual([{ check: 8, message: `Unexpected change to ${path}` }]);
});

test.each(['feature', '../counter', 'missing'])(
  'it refuses a target that is no feature or effect: %s',
  async (name) => {
    const ctx = setupTest();

    const result = await runRemoval(ctx.root, ['badge', name], ctx.inventory, () => {
      throw new Error('unexpected copy');
    });

    expect(result).toStrictEqual([
      { check: 8, message: `Choose a registered feature or effect. ${name} isn't one.` },
    ]);
  },
);

test('it refuses to unlink a dependency from another feature', async () => {
  const ctx = setupTest();

  ctx.write(
    'modules/badge/package.json',
    JSON.stringify({ name: '@vers/badge', dependencies: { '@vers/counter': 'workspace:*' } }),
  );

  const result = await runRemoval(ctx.root, ['counter'], ctx.inventory, () => {
    throw new Error('unexpected copy');
  });

  expect(result).toStrictEqual([
    {
      check: 8,
      message:
        'modules/badge/package.json depends on @vers/counter, which goes. Remove that link first.',
    },
  ]);
});

test('it restores committed service defaults with a locked source index', async () => {
  const ctx = setupTest();
  const path = 'services/game/.env.development';

  ctx.write(path, 'SYNTHETIC=original');
  ctx.commit();
  ctx.write(path, 'SYNTHETIC=local');
  ctx.write('apps/desktop/.env.example', 'SYNTHETIC=staged');
  Bun.spawnSync(['git', 'add', 'apps/desktop/.env.example'], readRemovalOptions(ctx.root));
  ctx.write('.git/index.lock', 'held');

  const result = await runRemoval(ctx.root, ['counter'], ctx.inventory, (copy) => {
    expect(readFileSync(join(copy, path), 'utf8')).toBe('SYNTHETIC=original');
    expect(existsSync(join(copy, 'apps/desktop/.env.example'))).toBe(false);

    return [];
  });

  expect(result).toStrictEqual([]);
  expect(readFileSync(join(ctx.root, '.git/index.lock'), 'utf8')).toBe('held');
});

test('it checks removal children', async () => {
  const ctx = setupTest();
  const policy = [process.env['GIT_ALLOW_PROTOCOL'], process.env['GIT_CONFIG_NOSYSTEM']];

  ctx.write('.gitignore', 'node_modules/\ncache/\n');
  ctx.write('bunfig.toml', '[install.cache]\ndir = "./cache"\n');
  ctx.write('policy.json', JSON.stringify(policy));

  ctx.write(
    'check.js',
    `const env=process.env;
if (env.GIT_DIR || env.GIT_INDEX_FILE || JSON.stringify([env.GIT_ALLOW_PROTOCOL,env.GIT_CONFIG_NOSYSTEM]) !== await Bun.file('policy.json').text()) throw Error('unexpected child Git environment');
if (Bun.spawnSync(['git','rev-parse','--show-toplevel']).stdout.toString().trim() !== process.cwd()) throw Error('wrong checkout');
await Bun.write(process.argv[2], 'ok');`,
  );

  ctx.write(
    'package.json',
    JSON.stringify({
      name: 'fixture',
      workspaces: ['modules/badge'],
      scripts: { preinstall: 'bun check.js installed' },
    }),
  );

  ctx.write(
    'bun.lock',
    '{ "lockfileVersion": 1, "workspaces": { "": { "name": "fixture" } }, "packages": {} }',
  );

  ctx.write('services/game/.env.development', 'SYNTHETIC=original');
  ctx.commit();
  ctx.write('.git/index.lock', 'held');

  const result = await runRemoval(ctx.root, ['counter'], ctx.inventory, async (copy, run) => {
    expect(readFileSync(join(copy, 'services/game/.env.development'), 'utf8')).toBe(
      'SYNTHETIC=original',
    );

    expect(readFileSync(join(copy, 'installed'), 'utf8')).toBe('ok');

    rmSync(join(copy, 'installed'));

    const status = await run(['check.js', 'validated']);

    expect(status).toBe(0);
    expect(readFileSync(join(copy, 'validated'), 'utf8')).toBe('ok');

    rmSync(join(copy, 'validated'));

    return [];
  });

  expect(result).toStrictEqual([]);
});

test.each(['clone', 'linked'])(
  'it preserves the %s caller during removal in a Git hook',
  (layout) => {
    const ctx = setupTest();
    const hook = ctx.prepareHook(layout);
    const before = hook.snapshot();

    hook.invoke();

    expect(hook.snapshot()).toStrictEqual(before);
  },
);

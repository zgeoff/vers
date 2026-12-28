import { existsSync, lstatSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { isBuiltin } from 'node:module';
import { basename, dirname, join } from 'node:path';
import { createStage } from '@vers/fight';
import { format } from 'oxfmt';
import { z } from 'zod';
import { buildEffectManifest, rulesManifest } from './build-effect-manifest';
import { buildLists, effectListPath, readFormattedList } from './build-lists';
import { checkEffectExamples } from './check-effect-examples';
import { checkWalls } from './check-walls';
import { compareCore, enforcementPath } from './compare-core';
import { fileShapes } from './constants';
import { readCore } from './read-core';
import { readEffectRegistration } from './read-effect-registration';
import { readFeatureExamples, readFeatures, readPreviousFaucets } from './read-features';
import { readTableFaults } from './read-table-faults';
import { runFeatureExamples } from './run-feature-examples';
import { runRemoval } from './run-removal';

const strings = z.array(z.string());
const values = z.object({ dayLimitMs: z.null() }).strict();

const schema = z
  .object({
    core: strings,
    old: strings,
    carried: strings,
    outside: strings,
    types: z.record(z.string(), z.string()),
    offline: z.object({ adapters: strings, values }).strict(),
  })
  .strict();

const manifest = z.object({
  name: z.string(),
  dependencies: z.record(z.string(), z.string()).default({}),
  devDependencies: z.record(z.string(), z.string()).default({}),
});

export async function runWalls(
  args: Array<string>,
  startOnline?: Parameters<typeof runFeatureExamples>[2],
) {
  const parsed = schema.safeParse(JSON.parse(readFileSync('walls.json', 'utf8')));

  if (!parsed.success) {
    if (
      parsed.error.issues.some((issue) => issue.path[0] === 'offline' && issue.path[1] === 'values')
    ) {
      console.error('check 13 — Use only dayLimitMs: null as the offline value.');

      return 1;
    }

    throw parsed.error;
  }

  const walls = parsed.data;

  const excluded = (path: string) =>
    walls.old.some((folder) => path === folder || path.startsWith(`${folder}/`));

  const packages = [
    'libs/*',
    'modules/*',
    'modules/*/*',
    'adapters/*',
    'services/*',
    'apps/*',
    'testing/*',
    'scripts',
  ]
    .flatMap((pattern) => listManifests(pattern))
    .map((path) => dirname(path))
    .filter((path) => !excluded(path))
    .toSorted();

  const folders = ['simulation', 'solo', 'online']
    .flatMap((area) => readFolders(`modules/${area}`).map((name) => `modules/${area}/${name}`))
    .filter((path) => !walls.core.includes(path));

  const core = packages.filter(
    (path) =>
      path.startsWith('libs/') ||
      /^modules\/(?:ownership|play|replay|keys|solo\/feature)\b/u.test(path) ||
      walls.core.includes(path),
  );

  const readWorkspace = () => {
    const files = packages.flatMap((path) => listSources(path)).filter((file) => !excluded(file));

    return readCore(core, folders, process.cwd(), files);
  };

  let result = await readWorkspace();

  if (args[0] === '--compare') {
    const ref = args[1] ?? 'main';
    const base = readGit(['rev-parse', '--verify', '--end-of-options', `${ref}^{commit}`]).trim();

    const old = readGit(['ls-tree', '--name-only', base, 'walls.json'])
      ? schema.parse(JSON.parse(readGit(['show', `${base}:walls.json`])))
      : { core: [], old: [], carried: [], outside: [], offline: null, types: {} };

    const untracked = readGit(['ls-files', '--others', '--exclude-standard']).split('\n');

    const changed = [
      ...readGit(['diff', '--no-renames', '--name-only', base]).split('\n'),
      ...untracked,
    ];

    const added = [
      ...readGit(['diff', '--no-renames', '--name-only', '--diff-filter=A', base]).split('\n'),
      ...untracked,
    ];

    const enforcement = Object.fromEntries(
      changed
        .filter(
          (path) => enforcementPath.test(path) && !path.endsWith('.md') && !path.includes('.test.'),
        )
        .map((path) => [
          path,
          {
            was: readGit(['ls-tree', '--name-only', base, '--', path])
              ? readGit(['show', `${base}:${path}`])
              : '',
            is: readText(path),
          },
        ]),
    );

    const previous = readSimulationTree(base, old.core);
    const current = folders.filter((path) => path.startsWith('modules/simulation/'));

    const changedRegistration =
      changed.includes(rulesManifest) ||
      changed.includes(effectListPath) ||
      previous.folders.join('\n') !== current.join('\n');

    const registration = changedRegistration
      ? {
          was: await readEffectRegistration(previous.folders, previous.read),
          now: await readEffectRegistration(current, readRegularFile),
        }
      : undefined;

    const comparison = compareCore(
      old,
      { ...walls, core, types: result.types },
      {
        changed,
        added,
        enforcement,
        ...(registration && { registration }),
      },
    );

    console.log(JSON.stringify(comparison, null, 2));

    return comparison.kind === 'core' && comparison.newFeatureFiles.length > 0 ? 1 : 0;
  }

  const screens = readFolders('apps/web/src/features');

  const metadata = await readFeatures(folders, result.exportsByFeature);
  const previous = await readPreviousFaucets();

  const retired = [
    ...new Set([
      ...previous.retired,
      ...Object.keys(previous.faucets).filter((name) => !Object.hasOwn(metadata.faucets, name)),
    ]),
  ].toSorted();

  const lists = buildLists({ ...metadata, screens, retired });
  const expected: Record<string, string> = {};

  for (const [path, source] of Object.entries(lists)) {
    expected[path] = await readFormattedList(path, source);
  }

  const writing = args[0] === '--write';
  const names = metadata.effects.map((group) => group.effect.id);

  const former = await readPreviousEffects();

  const removed = former.filter((name) => !folders.includes(`modules/simulation/${name}`));
  const generating = names.length > 0 || removed.length > 0;

  if (generating) {
    const source = readRegularFile(rulesManifest);
    const generated = source === undefined ? null : buildEffectManifest(source, names, removed);

    if (generated !== null) {
      expected[rulesManifest] = generated;
    }
  }

  if (writing) {
    const changed = Object.entries(expected).some(([path, source]) => readText(path) !== source);

    for (const [path, source] of Object.entries(expected)) {
      writeFileSync(path, source);
    }

    if (changed) {
      result = await readWorkspace();
    }

    const next = { ...walls, core, types: result.types };

    const inventory = await format('walls.json', JSON.stringify(next), { printWidth: 100 });

    writeFileSync('walls.json', inventory.code);
  }

  const actual = Object.fromEntries(Object.keys(expected).map((path) => [path, readText(path)]));
  const missing: Array<string> = [];
  const dependencies: Array<string> = [];
  const hashUsers: Array<string> = [];

  const offline = new Set<string>();
  const online = new Set<string>();

  const adapters = new Set(
    packages.filter((path) => path.startsWith('adapters/')).map((path) => basename(path)),
  );

  const scanner = new Bun.Transpiler({ loader: 'ts' });
  const jsx = new Bun.Transpiler({ loader: 'tsx' });

  for (const path of packages) {
    const pkg = manifest.parse(JSON.parse(readText(`${path}/package.json`)));
    const declared = { ...pkg.dependencies, ...pkg.devDependencies };

    if (/^(?:libs|modules)\//u.test(path)) {
      if (
        Object.hasOwn(declared, '@noble/hashes') &&
        !['libs/canonical-json', 'libs/rolls'].includes(path)
      ) {
        hashUsers.push(path);
      }

      dependencies.push(
        ...Object.keys(pkg.dependencies).filter((name) => !name.startsWith('@vers/')),
      );
    }

    for (const file of new Bun.Glob('src/**/*.{ts,tsx,js,jsx}').scanSync(path)) {
      const full = `${path}/${file}`;

      if (excluded(full)) {
        continue;
      }

      const parser = file.endsWith('x') ? jsx : scanner;

      const specifiers = new Set([
        ...parser.scanImports(readText(full)).map((entry) => entry.path),
        ...(result.imports.get(full) ?? []),
      ]);

      for (const specifier of specifiers) {
        if (isBuiltin(specifier) || specifier.startsWith('bun:') || specifier === 'bun') {
          continue;
        }

        const parts = specifier.startsWith('@') ? 2 : 1;

        const name = specifier.startsWith('.')
          ? resolveAdapter(full, specifier)
          : specifier.split('/').slice(0, parts).join('/');

        if (name === undefined || (specifier.startsWith('.') && name === pkg.name)) {
          continue;
        }

        if (!Object.hasOwn(declared, name)) {
          missing.push(`${name} for ${full}`);
        }

        if (
          adapters.has(basename(name)) &&
          !file.includes('.test.') &&
          /^(?:apps|services)\//u.test(path)
        ) {
          (path === 'apps/offline' ? offline : online).add(basename(name));
        }
      }
    }
  }

  const faults = checkWalls({
    ...metadata,
    actual,
    expected,
    retired,
    screens,
    groups: ['avatars', 'accounts'],
    dependencies,
    missing,
    outside: walls.outside,
    types: result.types,
    recorded: writing ? result.types : walls.types,
    inputs: result.inputs,
    tables: Object.values(fileShapes).flatMap((shape) => readTableFaults(shape)),
    offline: [...offline].filter((name) => !online.has(name)),
    adapters: walls.offline.adapters,
  });

  for (const path of hashUsers) {
    faults.push({
      check: 5,
      message: `${path} must use @vers/canonical-json or @vers/rolls for hashes.`,
    });
  }

  if (!writing && core.join(',') !== walls.core.join(',')) {
    faults.push({ check: 3, message: 'Update the core package list.' });
  }

  if (generating && !Object.hasOwn(expected, rulesManifest)) {
    faults.push({
      check: 1,
      message: `Expected workspace:* effect dependencies in ${rulesManifest}`,
    });
  }

  faults.push(...checkEffectExamples(metadata.effects, createStage));

  if (args[0] === '--delete' && faults.length === 0) {
    const target = args.length === 2 ? args[1] : undefined;

    faults.push(
      ...(await runRemoval(
        process.cwd(),
        target ?? '',
        { ...metadata, screens, retired },
        async (_copy, run) => {
          const filters = packages
            .filter(
              (path) =>
                core.includes(path) || path.startsWith('services/') || path.startsWith('apps/'),
            )
            .map((path) => `--filter=./${path}`);

          for (const command of [
            ['scripts/src/bin/write-game-image.ts'],
            ['run', 'walls', '--write'],
            ['run', 'walls'],
            ['run', 'typecheck'],
            ['x', 'turbo', 'run', 'test', '--concurrency=1', ...filters],
          ]) {
            if ((await run(command)) !== 0) {
              throw new Error(`check 9 — Fix failure after removal: bun ${command.join(' ')}`);
            }
          }
        },
      )),
    );
  } else if (faults.length === 0) {
    for (const path of folders.filter((folder) => !folder.startsWith('modules/simulation/'))) {
      const examples = await readFeatureExamples(path);

      faults.push(...(await runFeatureExamples(basename(path), examples, startOnline)));
    }
  }

  for (const fault of faults) {
    console.error(`check ${fault.check} — ${fault.message}`);
  }

  return faults.length > 0 ? 1 : 0;
}

function listManifests(pattern: string) {
  return [...new Bun.Glob(`${pattern}/package.json`).scanSync('.')];
}

function readFolders(path: string) {
  return readdirSync(path, { withFileTypes: true })
    .filter(
      (entry) =>
        entry.isDirectory() && entry.name !== 'node_modules' && !entry.name.startsWith('.'),
    )
    .map((entry) => entry.name)
    .toSorted();
}

function listSources(path: string) {
  return [...new Bun.Glob('src/**/*.{ts,tsx,js,jsx}').scanSync(path)].map(
    (file) => `${path}/${file}`,
  );
}

function readGit(args: Array<string>) {
  const result = Bun.spawnSync(['git', ...args]);

  if (!result.success) {
    throw new Error(result.stderr.toString());
  }

  return result.stdout.toString();
}

function readText(path: string) {
  return existsSync(path) ? readFileSync(path, 'utf8') : '';
}

function readSimulationTree(base: string, core: ReadonlyArray<string>) {
  const tree = readGit(['ls-tree', '-r', '-z', base, '--', 'modules/simulation']);

  const files = new Set<string>();
  const folders = new Set<string>();

  for (const line of tree.split('\0')) {
    const path = line.slice(line.indexOf('\t') + 1);
    const [name, child] = path.slice('modules/simulation/'.length).split('/');

    if (
      name === undefined ||
      child === undefined ||
      name.startsWith('.') ||
      name === 'node_modules'
    ) {
      continue;
    }

    const folder = `modules/simulation/${name}`;

    if (!core.includes(folder)) {
      folders.add(folder);
    }

    if (line.startsWith('100644 blob ')) {
      files.add(path);
    }
  }

  return {
    folders: [...folders].toSorted(),
    read: (path: string) => (files.has(path) ? readGit(['show', `${base}:${path}`]) : undefined),
  };
}

function readRegularFile(path: string) {
  const stat = lstatSync(path, { throwIfNoEntry: false });

  const regular =
    stat !== undefined &&
    stat.isFile() &&
    (stat.mode & 0o111) === 0 &&
    !lstatSync(dirname(path)).isSymbolicLink();

  return regular ? readFileSync(path, 'utf8') : undefined;
}

async function readPreviousEffects() {
  if (!existsSync('.git') || !readGit(['ls-tree', '--name-only', 'HEAD', 'walls.json'])) {
    return [];
  }

  const previous = schema.parse(JSON.parse(readGit(['show', 'HEAD:walls.json'])));
  const tree = readSimulationTree('HEAD', previous.core);

  const registration = await readEffectRegistration(tree.folders, tree.read);

  return registration?.names ?? [];
}

function resolveAdapter(file: string, specifier: string) {
  const [area, folder] = join(dirname(file), specifier).split('/');

  return area === 'adapters' && folder !== undefined ? `@vers/${folder}` : undefined;
}

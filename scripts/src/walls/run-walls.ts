import { existsSync, lstatSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, dirname } from 'node:path';
import { createStage } from '@vers/fight';
import { z } from 'zod';
import { buildEffectManifest, rulesManifest } from './build-effect-manifest';
import { buildLists, readFormattedList } from './build-lists';
import { checkEffectExamples } from './check-effect-examples';
import { readEffectRegistration } from './read-effect-registration';
import { readFeatureExamples, readFeatures, readPreviousFaucets } from './read-features';
import { runFeatureExamples } from './run-feature-examples';
import { runRemoval } from './run-removal';
import type { Fault } from './types';

const strings = z.array(z.string());
const schema = z.object({ core: strings, old: strings });

export async function runWalls(
  args: Array<string>,
  startOnline?: Parameters<typeof runFeatureExamples>[2],
) {
  const walls = schema.parse(JSON.parse(readFileSync('walls.json', 'utf8')));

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

  const screens = readFolders('apps/web/src/features');

  const metadata = await readFeatures(folders);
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
    for (const [path, source] of Object.entries(expected)) {
      writeFileSync(path, source);
    }
  }

  const faults: Array<Fault> = Object.entries(expected)
    .filter(([path, source]) => readText(path) !== source)
    .map(([path]) => ({ check: 1, message: `${path} is stale. Run bun run walls --write.` }));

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
                /^(?:libs|services|apps|modules\/(?:ownership|play|replay|keys))\//u.test(
                  `${path}/`,
                ) || walls.core.includes(path),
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

async function readPreviousEffects() {
  if (!existsSync('.git') || !readGit(['ls-tree', '--name-only', 'HEAD', 'walls.json'])) {
    return [];
  }

  const previous = schema.parse(JSON.parse(readGit(['show', 'HEAD:walls.json'])));
  const tree = readSimulationTree('HEAD', previous.core);

  const registration = await readEffectRegistration(tree.folders, tree.read);

  return registration?.names ?? [];
}

function readGit(args: Array<string>) {
  const result = Bun.spawnSync(['git', ...args]);

  if (!result.success) {
    throw new Error(result.stderr.toString());
  }

  return result.stdout.toString();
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

function readText(path: string) {
  return existsSync(path) ? readFileSync(path, 'utf8') : '';
}

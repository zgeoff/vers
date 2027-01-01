import { existsSync, lstatSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, dirname } from 'node:path';
import { createStage } from '@vers/fight';
import type { FileShape } from '@vers/sqlite';
import { z } from 'zod';
import { buildEffectManifest, rulesManifest } from './build-effect-manifest';
import { buildLists, readFormattedList } from './build-lists';
import { checkEffectExamples } from './check-effect-examples';
import { checkWalls } from './check-walls';
import { pickEffectName } from './pick-effect-name';
import { readCallFaults } from './read-call-faults';
import { readEffectRegistration } from './read-effect-registration';
import { readFeatureExamples, readFeatures, readPreviousFaucets } from './read-features';
import { readPublicNames } from './read-public-names';
import { readTableFaults } from './read-table-faults';
import { readWorkshopNames } from './read-workshop-names';
import { runFeatureExamples } from './run-feature-examples';
import { runRemoval } from './run-removal';
import type { Fault } from './types';

const strings = z.array(z.string());

const schema = z.strictObject({
  core: strings,
  old: strings,
  names: z.record(z.string(), strings),
});

export async function runWalls(
  args: Array<string>,
  shapes: ReadonlyArray<FileShape>,
  startOnline?: Parameters<typeof runFeatureExamples>[2],
) {
  const walls = schema.parse(JSON.parse(readFileSync('walls.json', 'utf8')));

  const folders = listManifests('modules/*')
    .map((path) => dirname(path))
    .filter((path) => !walls.core.includes(path))
    .toSorted();

  const metadata = await readFeatures(folders);

  // a folder that exports a screen counts without its feature too, so a leftover one is refused
  const screens = readFolders('modules/game-client/src').filter((name) =>
    /^export const screen\b/mu.test(
      readRegularFile(`modules/game-client/src/${name}/index.ts`) ?? '',
    ),
  );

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
  const effects = metadata.effects.map((group) => group.effect.id);

  const former = await readPreviousEffects();

  const removed = former.filter((name) => !folders.includes(`modules/effect-${name}`));
  const generating = effects.length > 0 || removed.length > 0;

  if (generating) {
    const source = readRegularFile(rulesManifest);
    const generated = source === undefined ? null : buildEffectManifest(source, effects, removed);

    if (generated !== null) {
      expected[rulesManifest] = generated;
    }
  }

  if (writing) {
    for (const [path, source] of Object.entries(expected)) {
      writeFileSync(path, source);
    }
  }

  // the workshop's own calls carry the content that a designer wrote, and no game page makes them
  const typed = walls.core.filter(
    (path) => path !== 'modules/workshop' && existsSync(`${path}/src/index.ts`),
  );

  const [names, inputs, workshopNames] = await Promise.all([
    readPublicNames(process.cwd()),
    readCallFaults(typed, folders, process.cwd()),
    readWorkshopNames(process.cwd()),
  ]);

  if (writing) {
    const source = JSON.stringify({ ...walls, names });

    const formatted = await readFormattedList('walls.json', source);

    writeFileSync('walls.json', formatted);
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

  faults.push(
    ...checkWalls({
      features: metadata.features,
      retired,
      listedNames: writing ? names : walls.names,
      names,
      inputs,
      tables: shapes.flatMap((shape) => readTableFaults(shape)),
      workshopNames,
    }),
    ...checkEffectExamples(metadata.effects, createStage),
  );

  if (args[0] === '--delete' && faults.length === 0) {
    const target = args.length === 2 ? args[1] : undefined;

    faults.push(
      ...(await runRemoval(
        process.cwd(),
        target ?? '',
        { ...metadata, screens, retired },
        async (copy, run) => {
          const filters = listTested(walls)
            .filter((path) => existsSync(`${copy}/${path}`))
            .map((path) => `--filter=./${path}`);

          for (const command of [
            ['scripts/src/bin/write-game-image.ts'],
            ['run', 'walls', '--write'],
            ['run', 'walls'],
            ['run', 'typecheck'],
            ['x', 'turbo', 'run', 'test', '--concurrency=1', ...filters],
          ]) {
            if ((await run(command)) !== 0) {
              throw new Error(`check 8 — Fix failure after removal: bun ${command.join(' ')}`);
            }
          }
        },
      )),
    );
  } else if (faults.length === 0) {
    for (const path of folders.filter((folder) => pickEffectName(folder) === null)) {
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

  const tree = readEffectTree('HEAD');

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

function readEffectTree(base: string) {
  const tree = readGit(['ls-tree', '-r', '-z', base, '--', 'modules']);

  const files = new Set<string>();
  const folders = new Set<string>();

  for (const line of tree.split('\0')) {
    const path = line.slice(line.indexOf('\t') + 1);
    const [name, child] = path.slice('modules/'.length).split('/');

    if (name === undefined || child === undefined) {
      continue;
    }

    if (pickEffectName(name) !== null) {
      folders.add(`modules/${name}`);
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

function readText(path: string) {
  return existsSync(path) ? readFileSync(path, 'utf8') : '';
}

function listTested(walls: z.output<typeof schema>) {
  return ['libs/*', 'modules/*', 'services/*', 'apps/*']
    .flatMap((pattern) => listManifests(pattern))
    .map((path) => dirname(path))
    .filter(
      (path) =>
        !walls.old.some((folder) => path === folder || path.startsWith(`${folder}/`)) &&
        (/^(?:libs|services|apps)\//u.test(path) || walls.core.includes(path)),
    )
    .toSorted();
}

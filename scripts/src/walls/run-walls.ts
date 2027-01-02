import { existsSync, lstatSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, dirname } from 'node:path';
import { createStage } from '@vers/fight';
import type { FileShape } from '@vers/sqlite';
import { z } from 'zod';
import { applyRemoval } from './apply-removal';
import { readFormattedList, removalsPath } from './build-lists';
import { checkEffectExamples } from './check-effect-examples';
import { checkWalls } from './check-walls';
import { countRemovals } from './count-removals';
import { parseDeleteArgs } from './parse-delete-args';
import { pickEffectName } from './pick-effect-name';
import { readCallFaults } from './read-call-faults';
import { readFeatureExamples, readFeatures, readRegistered } from './read-features';
import { readPublicNames } from './read-public-names';
import { readRegistration } from './read-registration';
import { readSlotNames } from './read-slot-names';
import { readTableFaults } from './read-table-faults';
import { readToyFolders } from './read-toy-folders';
import { readToyNames } from './read-toy-names';
import { readWorkshopNames } from './read-workshop-names';
import { runCopyChecks } from './run-copy-checks';
import { runFeatureExamples } from './run-feature-examples';
import { runKindAddition } from './run-kind-addition';
import { runRemoval } from './run-removal';
import type { Fault } from './types';

const strings = z.array(z.string());

const schema = z.strictObject({
  core: strings,
  names: z.record(z.string(), strings),
});

export async function runWalls(
  args: Array<string>,
  shapes: ReadonlyArray<FileShape>,
  startOnline?: Parameters<typeof runFeatureExamples>[2],
) {
  const walls = schema.parse(JSON.parse(readFileSync('walls.json', 'utf8')));
  const folders = readToyFolders('.');

  const metadata = await readFeatures(folders);

  // a folder that exports a screen counts without its feature too, so a leftover one is refused
  const screens = readFolders('modules/game-client/src').filter((name) =>
    /^export const screen\b/mu.test(
      readRegularFile(`modules/game-client/src/${name}/index.ts`) ?? '',
    ),
  );

  const registered = await readRegistered();

  const gone = registered.names.filter((name) => !Object.hasOwn(metadata.faucets, name));
  const removals = countRemovals(registered.removals, gone);

  const registration = await readRegistration(
    { ...metadata, screens, removals },
    readPackages(),
    readRegularFile,
  );

  const expected = registration.files;
  const writing = args[0] === '--write';

  if (writing) {
    for (const [path, source] of Object.entries(expected)) {
      writeFileSync(path, source);
    }

    for (const name of gone) {
      console.error(
        `Counted ${name} as removed, so the next release clears its rows. If it comes back, undo its count in ${removalsPath}.`,
      );
    }
  }

  // the workshop's own calls carry the content that a designer wrote, and no game page makes them
  const typed = walls.core.filter(
    (path) => path !== 'modules/workshop' && existsSync(`${path}/src/index.ts`),
  );

  const toys = metadata.features.map((feature) => feature.name);

  const [names, inputs, workshopNames, toyNames, slotNames] = await Promise.all([
    readPublicNames(process.cwd()),
    readCallFaults(typed, folders, process.cwd()),
    readWorkshopNames(process.cwd()),
    readToyNames(process.cwd(), {
      names: toys,
      effects: metadata.features
        .filter((feature) => feature.kind === 'effect')
        .map((feature) => feature.name),
      kinds: readFolders('modules/fight/src/encounters'),
      lists: Object.keys(expected),
    }),
    readSlotNames(process.cwd(), toys),
  ]);

  if (writing) {
    const source = JSON.stringify({ ...walls, names });

    const formatted = await readFormattedList('walls.json', source);

    writeFileSync('walls.json', formatted);
  }

  const faults: Array<Fault> = Object.entries(expected)
    .filter(([path, source]) => readText(path) !== source)
    .map(([path]) => ({ check: 1, message: `${path} is stale. Run bun run walls --write.` }));

  faults.push(
    ...registration.faults,
    ...checkWalls({
      features: metadata.features,
      listedNames: writing ? names : walls.names,
      names,
      inputs,
      tables: shapes.flatMap((shape) => readTableFaults(shape)),
      workshopNames,
      toyNames,
      slotNames,
    }),
    ...checkEffectExamples(metadata.effects, createStage),
  );

  const data = { ...metadata, screens, removals };

  if (args[0] === '--add-kind' && faults.length === 0) {
    faults.push(...(await runKindAddition(process.cwd())));
  } else if (args[0] === '--delete' && faults.length === 0) {
    const request = parseDeleteArgs(args.slice(1));

    if (request.kind === 'refused') {
      faults.push({ check: 8, message: request.message });
    } else if (request.isApplying) {
      const applied = await applyRemoval(process.cwd(), request.asked, data);

      faults.push(...applied.faults);

      for (const line of describeApplied(applied)) {
        console.log(line);
      }
    } else {
      faults.push(
        ...(await runRemoval(process.cwd(), request.asked, data, (copy, run) =>
          runCopyChecks(copy, run, request.hasJourneys),
        )),
      );

      if (!request.hasJourneys) {
        console.log(
          "Ran no browser, window or workshop page journey, and not the simulator's guards. Add --journeys to run them.",
        );
      }
    }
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

const named = z.object({ name: z.string().default('') });

function readPackages() {
  const patterns = [
    '{adapters,apps,contracts,libs,modules,services,testing}/*',
    'libs/*/*',
    '{infra,scripts}',
  ];

  const names = patterns
    .flatMap((pattern) => listManifests(pattern))
    .map((path) => named.parse(JSON.parse(readFileSync(path, 'utf8'))).name);

  return new Set(names);
}

function listManifests(pattern: string) {
  return [...new Bun.Glob(`${pattern}/package.json`).scanSync('.')];
}

function readText(path: string) {
  return existsSync(path) ? readFileSync(path, 'utf8') : '';
}

function describeApplied(applied: Awaited<ReturnType<typeof applyRemoval>>) {
  if (applied.faults.length > 0) {
    return [];
  }

  const content =
    applied.contentLines.length > 0
      ? [
          'Edit these content lines, then follow "Wiping saved avatars" in docs/design/avatar-chain/switch.md:',
          ...applied.contentLines,
        ]
      : ['No content line names it.'];

  return [
    ...applied.folders.map((folder) => `Removed ${folder}`),
    ...content,
    'Run bun install, then bun run walls.',
  ];
}

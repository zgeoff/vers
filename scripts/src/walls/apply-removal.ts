import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { buildLists } from './build-lists';
import { collectLeaving, contentPaths, pickContentLines } from './content-names';
import { readPaths } from './read-paths';
import { readRemoval } from './read-removal';
import { readRemovalOptions } from './read-removal-options';
import type { Fault } from './types';

interface Applied {
  readonly faults: Array<Fault>;
  readonly folders: ReadonlyArray<string>;

  // what a person still edits, because only they know what the content should say
  readonly contentLines: ReadonlyArray<string>;
}

export async function applyRemoval(
  root: string,
  asked: string,
  data: Parameters<typeof buildLists>[0],
): Promise<Applied> {
  const plan = await readRemoval(root, asked, data);

  if (plan.kind === 'refused') {
    return { faults: plan.faults, folders: [], contentLines: [] };
  }

  const unsaved = readUnsaved(root, plan.folders);

  if (unsaved.length > 0) {
    const faults = unsaved.map((path) => ({
      check: 8,
      message: `Commit or remove your changes to ${path}.`,
    }));

    return { faults, folders: [], contentLines: [] };
  }

  for (const folder of plan.folders) {
    rmSync(join(root, folder), { recursive: true, force: true });
  }

  for (const [path, source] of Object.entries(plan.files)) {
    writeFileSync(join(root, path), source);
  }

  const names = plan.removed.map((feature) => feature.name);
  const leaving = collectLeaving(names, data.faucets);

  const contentLines = contentPaths
    .filter((path) => existsSync(join(root, path)))
    .flatMap((path) => pickContentLines(path, readFileSync(join(root, path), 'utf8'), leaving));

  return { faults: [], folders: plan.folders, contentLines };
}

// what an install, a build or a test run writes again
const rebuilt = /\/(?:node_modules|\.turbo|dist|test-report\.junit\.xml)(?:\/|$)/u;

function readUnsaved(root: string, folders: ReadonlyArray<string>) {
  const staged = Bun.spawnSync(
    ['git', 'diff', '--cached', '--name-only', '-z', '--', ...folders],
    readRemovalOptions(root),
  );

  if (!staged.success) {
    throw new Error(staged.stderr.toString());
  }

  const standard = '--exclude-standard';
  const changed = readPaths(root, ['--modified', '--others', standard, '--', ...folders]);

  // what git ignores can still be a person's own, such as a local .env file
  const ignored = readPaths(root, ['--others', '--ignored', standard, '--', ...folders]);

  return [
    ...new Set([
      ...staged.stdout.toString().split('\0').filter(Boolean),
      ...changed,
      ...ignored.filter((path) => !rebuilt.test(path)),
    ]),
  ];
}

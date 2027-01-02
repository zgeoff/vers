import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { buildLists } from './build-lists';
import { readFormattedList } from './build-lists';
import { collectLeaving, contentPaths, dropContent } from './content-names';
import { readRemoval } from './read-removal';
import { runInCopy } from './run-in-copy';
import type { CopyCheck, Fault } from './types';

export async function runRemoval(
  root: string,
  asked: string,
  data: Parameters<typeof buildLists>[0],
  verify: CopyCheck,
): Promise<Array<Fault>> {
  const plan = await readRemoval(root, asked, data);

  if (plan.kind === 'refused') {
    return plan.faults;
  }

  const paths = plan.paths.filter(
    (path) => !plan.folders.some((folder) => path.startsWith(folder)),
  );

  const names = plan.removed.map((feature) => feature.name);
  const kept = contentPaths.filter((path) => paths.includes(path));

  const content = await readContent(root, kept, collectLeaving(names, data.faucets));

  return runInCopy(root, { paths, files: { ...plan.files, ...content } }, verify);
}

// the text of each content file that named what goes
async function readContent(
  root: string,
  paths: ReadonlyArray<string>,
  leaving: ReturnType<typeof collectLeaving>,
) {
  const files: Record<string, string> = {};

  for (const path of paths) {
    const before: unknown = JSON.parse(readFileSync(join(root, path), 'utf8'));
    const after = dropContent(before, leaving).content;

    if (!Bun.deepEquals(before, after)) {
      files[path] = await readFormattedList(path, JSON.stringify(after));
    }
  }

  return files;
}

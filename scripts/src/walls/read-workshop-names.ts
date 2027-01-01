import { join } from 'node:path';

const GAME = new Bun.Glob('{apps,modules,services,libs,adapters,testing}/**/*');

// The workshop's own packages, what an install puts beside the game's files, and the list of all that
// `bun verify` can check, which has the workshop on it.
const LEFT_OUT =
  /^(?:apps\/workshop-[^/]+|modules\/workshop|libs\/workshop-contract|adapters\/drafts-[^/]+)\/|\/node_modules\/|^apps\/web\/src\/test-utils\/verify\/create-verify-registry(?:\.test)?\.ts$/u;

// Lists each file of the game that has the workshop's name in it, or in its path. An import rule
// misses an export that only the workshop calls.
export async function readWorkshopNames(root: string): Promise<Array<string>> {
  const named: Array<string> = [];

  for (const path of GAME.scanSync({ cwd: root, dot: true })) {
    if (LEFT_OUT.test(path)) {
      continue;
    }

    const text = await Bun.file(join(root, path)).text();

    if (/workshop/iu.test(`${path}\n${text}`)) {
      named.push(path);
    }
  }

  return named.toSorted();
}

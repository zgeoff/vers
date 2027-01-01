import { join } from 'node:path';

const GAME = new Bun.Glob('{modules,services,libs}/**/*');

// the workshop's own packages, and what an install puts beside the game's files
const LEFT_OUT = /^(?:modules\/workshop|libs\/workshop-contract)\/|\/node_modules\//u;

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

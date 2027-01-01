import { join } from 'node:path';

// one pattern for each depth, because Bun's glob matches nothing for a brace with a slash in it
const GAME = [
  '{modules,services,libs}/*/*',
  '{modules,services,libs}/*/src/**/*',
  'libs/*/*/*',
  'libs/*/*/src/**/*',
];

const OWN = ['modules/workshop/', 'libs/workshop-contract/'];

// Lists each file of the game that has the workshop's name in it, or in its path. An import rule
// misses an export that only the workshop calls.
export async function readWorkshopNames(root: string): Promise<Array<string>> {
  const named: Array<string> = [];
  const paths = GAME.flatMap((pattern) => [...new Bun.Glob(pattern).scanSync(root)]);

  for (const path of new Set(paths)) {
    if (OWN.some((folder) => path.startsWith(folder)) || path.includes('/node_modules/')) {
      continue;
    }

    const text = await Bun.file(join(root, path)).text();

    if (/workshop/iu.test(`${path}\n${text}`)) {
      named.push(path);
    }
  }

  return named.toSorted();
}

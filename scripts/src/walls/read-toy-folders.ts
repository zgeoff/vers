import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { z } from 'zod';

const schema = z.object({ core: z.array(z.string()) });

// Lists the folder of each feature and each effect, which is every module that `walls.json` doesn't
// list as core.
export function readToyFolders(root: string): Array<string> {
  const source = readFileSync(join(root, 'walls.json'), 'utf8');
  const walls = schema.parse(JSON.parse(source));

  return [...new Bun.Glob('modules/*/package.json').scanSync(root)]
    .map((path) => dirname(path))
    .filter((path) => !walls.core.includes(path))
    .toSorted();
}

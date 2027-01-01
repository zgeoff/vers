import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import invariant from 'tiny-invariant';
import { API } from 'typescript/unstable/async';
import { z } from 'zod';
import type { PublicNames } from './types';

const listed = [
  'modules/fight',
  'modules/item',
  'modules/ledger',
  'modules/play',
  'modules/feature',
  'modules/rules',
  'modules/stats',
  'libs/report',
];

const manifest = z.object({
  name: z.string(),
  exports: z.record(z.string(), z.string()).default({}),
});

export async function readPublicNames(root: string): Promise<PublicNames> {
  const names: Record<string, Array<string>> = {};

  const api = new API();

  try {
    const snapshot = await api.updateSnapshot({
      openProjects: [resolve(root, 'tsconfig.foundation.json')],
    });

    const [project] = snapshot.getProjects();

    invariant(project);

    for (const folder of listed.filter((path) => existsSync(join(root, path, 'package.json')))) {
      const source: unknown = await Bun.file(join(root, folder, 'package.json')).json();

      const listing = manifest.parse(source);

      for (const [entry, target] of Object.entries(listing.exports)) {
        const file = await project.program.getSourceFile(resolve(root, folder, target));

        invariant(file, `check 2: provide ${folder}/${target}`);

        const module = await project.checker.getSymbolAtLocation(file);

        const symbols =
          module === undefined ? [] : await project.checker.getExportsOfModule(module);

        names[`${listing.name}${entry.slice(1)}`] = symbols.map((symbol) => symbol.name).toSorted();
      }
    }

    return names;
  } finally {
    await api.close();
  }
}

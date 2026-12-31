import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { z } from 'zod';

const manifest = z.object({ dependencies: z.record(z.string(), z.string()).default({}) });

// The rules only take types from these, so the built file holds none of their code.
const typesOnly = new Set(['libs/ledger-contract', 'libs/report']);

// Lists the folder of each package whose code is built into the rules file.
export function readRulesPackages(): Array<string> {
  const repo = resolve(import.meta.dir, '../../..');

  const found = new Set(['modules/rules']);

  for (const path of found) {
    const source: unknown = JSON.parse(readFileSync(join(repo, path, 'package.json'), 'utf8'));

    for (const name of Object.keys(manifest.parse(source).dependencies)) {
      const folder = ['modules', 'libs']
        .map((parent) => `${parent}/${name.replace('@vers/', '')}`)
        .find((candidate) => existsSync(join(repo, candidate, 'package.json')));

      if (folder !== undefined && !typesOnly.has(folder)) {
        found.add(folder);
      }
    }
  }

  return [...found].toSorted();
}

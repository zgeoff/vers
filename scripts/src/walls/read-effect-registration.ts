import { SyntaxKind } from 'typescript/unstable/ast';
import { createScanner } from 'typescript/unstable/ast/scanner';
import { z } from 'zod';
import { buildEffectManifest, rulesManifest } from './build-effect-manifest';
import {
  buildEffectList,
  buildStatList,
  effectListPath,
  getFactory,
  readFormattedList,
  statListPath,
} from './build-lists';
import { getEffectPackage } from './get-effect-package';
import { pickEffectName } from './pick-effect-name';
import type { EffectRegistration } from './types';

const effectPackage = z.object({
  name: z.string(),
  exports: z.object({ '.': z.literal('./src/index.ts') }),
});

export async function readEffectRegistration(
  folders: ReadonlyArray<string>,
  read: (path: string) => string | undefined,
): Promise<EffectRegistration | null> {
  const manifest = read(rulesManifest);
  const names = folders.flatMap((folder) => pickEffectName(folder) ?? []).toSorted();

  if (manifest === undefined || buildEffectManifest(manifest, names, []) !== manifest) {
    return null;
  }

  const stats: Array<string> = [];

  const scanner = new Bun.Transpiler({ loader: 'ts' });

  for (const folder of folders) {
    const name = pickEffectName(folder);
    const source = read(`${folder}/package.json`);
    const entry = read(`${folder}/src/index.ts`);

    if (
      source === undefined ||
      entry === undefined ||
      name === null ||
      !/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u.test(name)
    ) {
      return null;
    }

    try {
      const pkg = effectPackage.parse(JSON.parse(source));
      const values = scanner.scan(entry).exports;

      if (pkg.name !== getEffectPackage(name) || !values.includes(getFactory(name))) {
        return null;
      }

      const declared = readStats(scanner.transformSync(entry), name);

      if (!declared) {
        return null;
      }

      stats.push(...declared);
    } catch {
      return null;
    }
  }

  const expected = await readFormattedList(effectListPath, buildEffectList(names));
  const expectedStats = await readFormattedList(statListPath, buildStatList(stats));

  if (read(effectListPath) !== expected || read(statListPath) !== expectedStats) {
    return null;
  }

  return { names, manifest };
}

// Read literal metadata in either revision without running a feature from the tree under review.
function readStats(source: string, name: string) {
  const scanner = createScanner(true);

  scanner.setText(source);

  const tokens: Array<string> = [];

  while (scanner.scan() !== SyntaxKind.EndOfFile) {
    tokens.push(scanner.getTokenText());
  }

  const binding = ['import', '{', 'defineEffect', '}', 'from', '"@vers/fight"', ';'];

  if (findTokens(tokens, binding) === -1) {
    return null;
  }

  const header = [
    'export',
    'function',
    getFactory(name),
    '(',
    ')',
    '{',
    'return',
    'defineEffect',
    '(',
    '{',
  ];

  const start = findTokens(tokens, header);

  if (start === -1) {
    return null;
  }

  const fields = new Map<string, Array<string>>();

  let depth = 0;
  let closed = false;
  let key = '';

  for (let index = start + header.length; index < tokens.length; index++) {
    const token = tokens[index];

    if (token === undefined) {
      return null;
    }

    if (depth === 0 && token === '}') {
      closed = tokens[index + 1] === ')' && tokens[index + 2] === ';' && tokens[index + 3] === '}';
      break;
    }

    if (depth === 0 && token === ',') {
      key = '';
      continue;
    }

    if (!key) {
      if (!['id', 'stats', 'start', 'react'].includes(token) || fields.has(token)) {
        return null;
      }

      key = token;

      fields.set(key, []);
      continue;
    }

    if (['[', '(', '{'].includes(token)) {
      depth++;
    }

    if ([']', ')', '}'].includes(token)) {
      depth--;
    }

    fields.get(key)?.push(token);
  }

  const id = fields.get('id')?.join('');
  const stats = fields.get('stats')?.join('');

  if (
    !closed ||
    id !== `:${JSON.stringify(name)}` ||
    stats === undefined ||
    !stats.startsWith(':[')
  ) {
    return null;
  }

  const values = z.array(z.string()).parse(JSON.parse(stats.slice(1)));

  return values.length > 0 && values.every((stat) => stat.startsWith(`${name}/`)) ? values : null;
}

function findTokens(tokens: ReadonlyArray<string>, sought: ReadonlyArray<string>) {
  return tokens.findIndex((_, from) =>
    sought.every((token, index) => tokens[from + index] === token),
  );
}

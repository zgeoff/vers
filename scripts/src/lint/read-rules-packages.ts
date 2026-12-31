import { join, relative, resolve } from 'node:path';

const PACKAGE = /^(?:libs|modules)\/[^/]+(?=\/src\/)/u;

export async function readRulesPackages(): Promise<Array<string>> {
  const root = resolve(import.meta.dir, '../../..');

  const build = await Bun.build({
    entrypoints: [join(root, 'modules/rules/src/index.ts')],
    metafile: true,
  });

  const folders = Object.keys(build.metafile?.inputs ?? {}).flatMap(
    (path) => PACKAGE.exec(relative(root, resolve(path)))?.[0] ?? [],
  );

  return [...new Set(folders)].toSorted();
}

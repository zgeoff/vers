import { existsSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import invariant from 'tiny-invariant';
import { API, SymbolFlags } from 'typescript/unstable/async';
import type { Project, Type } from 'typescript/unstable/async';
import { pickEffectName } from './pick-effect-name';
import { readInputFaults } from './read-input-faults';
import type { PublicType } from './types';

export async function readCallFaults(
  core: ReadonlyArray<string>,
  features: ReadonlyArray<string>,
  root: string,
) {
  const api = new API();

  try {
    const snapshot = await api.updateSnapshot({
      openProjects: [resolve(root, 'tsconfig.foundation.json')],
    });

    const [project] = snapshot.getProjects();

    invariant(project);

    const all: Array<PublicType> = [];

    for (const folder of core) {
      const name = basename(folder);

      const exports = await readExports(project, resolve(root, folder, 'src/index.ts'), name);

      all.push(...exports);

      const file = resolve(root, folder, 'src/contract.ts');

      if (existsSync(file)) {
        const contract = await readExports(project, file, name);

        all.push(...listContractExports(exports, contract));
      }
    }

    const named = features.filter((path) => pickEffectName(path) === null);

    for (const shared of [
      { owner: 'canonical-json', file: resolve(root, 'libs/canonical-json/src/index.ts') },
      { owner: 'feature', file: resolve(root, 'libs/feature-contract/src/types.ts') },
    ]) {
      if (existsSync(shared.file)) {
        all.push(...(await readExports(project, shared.file, shared.owner)));
      }
    }

    for (const name of [
      'accounts',
      'game',
      'feature',
      ...named.map((folder) => basename(folder)),
    ]) {
      const file = resolve(root, `libs/${name}-contract/src/contract.ts`);

      const contract = await readExports(project, file, name);

      all.push(...contract.filter((entry) => entry.path === `${name}/contract`));
    }

    return await readInputFaults(project.checker, all);
  } finally {
    await api.close();
  }
}

async function readExports(project: Project, file: string, owner: string) {
  const source = await project.program.getSourceFile(file);

  invariant(source, `check 3: provide ${file}`);

  const checker = project.checker;

  const module = await checker.getSymbolAtLocation(source);

  invariant(module, `check 3: add the export in ${file}`);

  const types: Array<PublicType> = [];

  for (const entry of await checker.getExportsOfModule(module)) {
    const symbol = entry.flags & SymbolFlags.Alias ? await checker.getAliasedSymbol(entry) : entry;
    const value = Boolean(symbol.flags & SymbolFlags.Value);

    const type: Type | undefined =
      value && !(symbol.flags & SymbolFlags.Class)
        ? await checker.getTypeOfSymbol(symbol)
        : await checker.getDeclaredTypeOfSymbol(symbol);

    invariant(type, `Missing type ${entry.name}`);

    types.push({ path: `${owner}/${entry.name}`, type });
  }

  return types;
}

function listContractExports(index: Array<PublicType>, contract: Array<PublicType>) {
  const shared = new Map(index.map((entry) => [entry.path, entry.type.id]));

  const entries: Array<PublicType> = [];

  for (const entry of contract) {
    const original = shared.get(entry.path);

    if (original === undefined) {
      entries.push(entry);
    } else if (original !== entry.type.id) {
      entries.push({ ...entry, path: entry.path.replace('/', '/contract/') });
    }
  }

  return entries;
}

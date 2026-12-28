import { existsSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import invariant from 'tiny-invariant';
import { isStringLiteralLikeNode } from 'typescript/unstable/ast';
import { API, SymbolFlags } from 'typescript/unstable/async';
import type { Project, Type } from 'typescript/unstable/async';
import { z } from 'zod';
import { buildLists } from './build-lists';
import { readInputFaults } from './read-input-faults';
import type { PublicType, Surface } from './types';
import { writeTypeLines } from './write-type-lines';

export async function readCore(
  core: Array<string>,
  features: Array<string>,
  root = process.cwd(),
  files: Array<string> = [],
) {
  // Check 1 verifies the full list. Keep feature names out of derived core types such as OwnFigure.
  const figurePath = 'libs/report/src/names.generated.ts';
  const fileName = resolve(root, figurePath);
  const baseline = buildLists({ features: [], screens: [], faucets: {}, retired: [] })[figurePath];

  const api = new API({ fs: { readFile: (path) => (path === fileName ? baseline : undefined) } });

  try {
    const snapshot = await api.updateSnapshot({
      openProjects: [resolve(root, 'tsconfig.foundation.json')],
    });

    const [project] = snapshot.getProjects();

    invariant(project);

    const all: Array<PublicType> = [];

    const exportsByFeature = new Map<string, number>();

    for (const folder of [...core, 'modules/accounts', 'modules/device', ...features]) {
      const exports = await readExports(project, resolve(root, folder), 'index');

      if (features.includes(folder)) {
        exportsByFeature.set(folder, exports.values);

        if (!folder.startsWith('modules/simulation/')) {
          const contract = await readExports(project, resolve(root, folder), 'contract', true);

          all.push(...contract.types.filter((entry) => entry.contract));
        }
      } else {
        all.push(...exports.types);

        if (core.includes(folder) && folder.endsWith('-tables')) {
          const rows = await readTableExports(project, resolve(root, folder));

          all.push(...rows);
        }

        if (core.includes(folder) && existsSync(resolve(root, folder, 'src/contract.ts'))) {
          const contract = await readExports(project, resolve(root, folder), 'contract');

          all.push(...listContractExports(exports.types, contract.types));
        }
      }
    }

    const inputs = await readInputFaults(project.checker, all);

    const names = new Map<number, string>();

    const roots = all.filter((entry) =>
      core.some((path) => entry.path.startsWith(`${basename(path)}/`)),
    );

    for (const entry of roots) {
      if (
        entry.type.isObjectType() ||
        entry.type.isUnionType() ||
        entry.type.isIntersectionType()
      ) {
        names.set(entry.type.id, entry.path.slice(entry.path.indexOf('/') + 1));
      }
    }

    const surface: Surface = { checker: project.checker, lines: {}, names };

    for (const entry of roots) {
      if (entry.generated) {
        surface.lines[entry.path] = 'generated';
      } else {
        await writeTypeLines(surface, entry.type, entry.path);
      }
    }

    const imports = new Map<string, Array<string>>();

    for (const file of files) {
      const source = await project.program.getSourceFile(resolve(root, file));

      if (source) {
        imports.set(
          file,
          source.imports.filter((node) => isStringLiteralLikeNode(node)).map((node) => node.text),
        );
      }
    }

    return {
      imports,
      inputs,
      types: Object.fromEntries(
        Object.entries(surface.lines).toSorted(([left], [right]) => (left < right ? -1 : 1)),
      ),
      exportsByFeature,
    };
  } finally {
    await api.close();
  }
}

async function readExports(project: Project, folder: string, file: string, feature = false) {
  const source = await project.program.getSourceFile(resolve(folder, 'src', `${file}.ts`));

  invariant(source, `check 2: provide ${folder}/src/${file}.ts`);

  const checker = project.checker;

  const module = await checker.getSymbolAtLocation(source);

  invariant(module, `check 2: add the export in ${folder}`);

  const types: Array<PublicType> = [];
  let values = 0;

  for (const entry of await checker.getExportsOfModule(module)) {
    const symbol = entry.flags & SymbolFlags.Alias ? await checker.getAliasedSymbol(entry) : entry;
    const value = Boolean(symbol.flags & SymbolFlags.Value);

    if (value) {
      values++;
    }

    const type: Type | undefined =
      value && !(symbol.flags & SymbolFlags.Class)
        ? await checker.getTypeOfSymbol(symbol)
        : await checker.getDeclaredTypeOfSymbol(symbol);

    invariant(type, `Missing type ${entry.name}`);

    if (symbol.flags & SymbolFlags.Class) {
      const constructor = await checker.getTypeOfSymbol(symbol);

      invariant(constructor);

      types.push({
        path: `${basename(folder)}/${entry.name}.constructor`,
        type: constructor,
        contract: false,
        generated: false,
      });
    }

    types.push({
      path: `${basename(folder)}/${feature ? file : entry.name}`,
      type,
      contract: feature && value,
      generated: symbol.declarations.some((declaration) =>
        declaration.path.endsWith('.generated.ts'),
      ),
    });
  }

  return { types, values };
}

async function readTableExports(project: Project, folder: string) {
  const json: unknown = await Bun.file(resolve(folder, 'package.json')).json();

  const manifest = z.object({ exports: z.record(z.string(), z.string()) }).parse(json);
  const entries: Array<PublicType> = [];

  for (const [key, target] of Object.entries(manifest.exports)) {
    if (key !== '.') {
      const file = target.replace(/^\.\/src\//u, '').replace(/\.ts$/u, '');

      const rows = await readExports(project, folder, file);

      entries.push(...rows.types);
    }
  }

  return entries;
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

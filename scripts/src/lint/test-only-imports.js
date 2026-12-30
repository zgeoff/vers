import { existsSync, readFileSync, statSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { dirname, extname, join, relative, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const testSource =
  /(?:^testing\/|^modules\/[^/]+\/[^/]+\/(?:src\/)?examples(?:\/|\.[cm]?[jt]sx?$)|(?:^|\/)(?:test-utils|e2e)\/|(?:^|\/)test-setup\.[cm]?[jt]sx?$|\.(?:bench|test|spec)\.[cm]?[jt]sx?$)/u;
const testTarget =
  /(?:^testing\/|^modules\/[^/]+\/[^/]+\/(?:src\/)?examples(?:\/|\.(?:d\.)?[cm]?[jt]sx?$)|(?:^|\/)test-utils\/)/u;
const legacyTestTool = /(?:\/mocks\/|\/bin\/[^/]*\btest\b[^/]*\.[cm]?[jt]sx?$)/u;
const testOnlyImports = {
  meta: { type: 'problem', schema: [] },
  create(context) {
    const filename = context.physicalFilename;
    const root = resolveRoot(dirname(filename));
    if (root === null) {
      return {};
    }

    const from = relative(root, filename).split(sep).join('/');
    if (testSource.test(from)) {
      return {};
    }

    const legacy = readLegacy(root);
    const legacyCaller = legacyTestTool.test(from) && isLegacy(legacy, from);
    const parentURL = pathToFileURL(filename).href;

    const checkImport = (node, source = node.source, kind = 'import') => {
      const specifier = readSpecifier(source);
      if (specifier === null) {
        return;
      }

      for (const target of resolveTargets(parentURL, specifier, kind)) {
        const path = relative(root, target).split(sep).join('/');
        if (testTarget.test(path) && !(legacyCaller && isLegacy(legacy, path))) {
          context.report({ node, message: `Only tests can import ${path}.` });
          return;
        }
      }
    };

    const checkDeclaration = (node) => {
      const typeOnly =
        node.importKind === 'type' ||
        node.exportKind === 'type' ||
        (node.specifiers?.length > 0 &&
          node.specifiers.every(
            (part) => part.importKind === 'type' || part.exportKind === 'type',
          ));
      const kind = typeOnly ? 'types' : 'import';
      checkImport(node, node.source, kind);
    };

    return {
      ImportDeclaration: checkDeclaration,
      ExportNamedDeclaration: checkDeclaration,
      ExportAllDeclaration: checkDeclaration,
      ImportExpression(node) {
        checkImport(node);
      },
      TSImportType(node) {
        checkImport(node, node.source ?? node.argument?.literal, 'types');
      },
      TSImportEqualsDeclaration(node) {
        if (node.moduleReference.type === 'TSExternalModuleReference') {
          checkImport(node, node.moduleReference.expression, 'require');
        }
      },
      CallExpression(node) {
        const callee = node.callee;
        if (
          (callee.type === 'Identifier' && callee.name === 'require') ||
          (callee.type === 'MemberExpression' &&
            callee.object.type === 'MetaProperty' &&
            callee.object.meta.name === 'import' &&
            callee.object.property.name === 'meta' &&
            !callee.computed &&
            callee.property.name === 'require')
        ) {
          checkImport(node, node.arguments[0], 'require');
        }
      },
    };
  },
};

export default testOnlyImports;

function resolveRoot(directory) {
  if (existsSync(join(directory, 'walls.json'))) {
    return directory;
  }

  const parent = dirname(directory);
  return parent === directory ? null : resolveRoot(parent);
}

const legacyByRoot = new Map();

function readLegacy(root) {
  if (!legacyByRoot.has(root)) {
    const source = readFileSync(join(root, 'walls.json'), 'utf8');
    legacyByRoot.set(root, JSON.parse(source).old);
  }
  return legacyByRoot.get(root);
}

function isLegacy(legacy, path) {
  return legacy.some((folder) => path === folder || path.startsWith(`${folder}/`));
}

function readSpecifier(node) {
  if (node?.type === 'Literal' && typeof node.value === 'string') {
    return node.value;
  }

  if (node?.type === 'TemplateLiteral' && node.expressions.length === 0) {
    return node.quasis[0]?.value.cooked ?? null;
  }

  return null;
}

const environments = [
  ['node'],
  ['bun', 'node'],
  ['browser', 'module', 'production'],
  ['browser', 'module', 'development'],
  ['node', 'module', 'production'],
  ['node', 'module', 'development'],
  ['node', 'module', 'react-server', 'production'],
  ['node', 'module', 'react-server', 'development'],
];

function* resolveTargets(parentURL, specifier, kind) {
  const relativeSpecifier = /^[./]/u.test(specifier);
  const branches = relativeSpecifier ? environments.slice(0, 1) : environments;
  const modes = kind === 'types' ? ['types'] : [kind, 'types'];

  for (const mode of modes) {
    const typeOnly = mode === 'types';
    const candidates = importCandidates(specifier, typeOnly);
    const resolution = typeOnly ? ['types', kind === 'require' ? 'require' : 'import'] : [mode];
    for (const environment of branches) {
      const target = resolveTarget(parentURL, candidates, [...resolution, ...environment]);
      if (target !== null) {
        yield target;
      }
    }
  }
}

const extensions = ['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs'];
const extensionAliases = new Map([
  ['.js', ['.ts', '.tsx']],
  ['.mjs', ['.mts']],
  ['.cjs', ['.cts']],
  ['.jsx', ['.tsx']],
]);
const declarationAliases = new Map([
  ['.js', '.d.ts'],
  ['.jsx', '.d.ts'],
  ['.mjs', '.d.mts'],
  ['.cjs', '.d.cts'],
]);

function importCandidates(specifier, typeOnly) {
  if (!/^[./]/u.test(specifier)) {
    return [specifier];
  }
  const [path] = specifier.split(/[?#]/u, 1);
  const extension = extname(path);
  const declaration = declarationAliases.get(extension);
  const aliases = (extensionAliases.get(extension) ?? []).map(
    (alias) => path.slice(0, -extension.length) + alias,
  );
  const suffixes = typeOnly ? ['.ts', '.tsx', '.d.ts', ...extensions.slice(2)] : extensions;
  if (typeOnly && declaration !== undefined) {
    aliases.push(path.slice(0, -extension.length) + declaration);
  }
  const explicit = typeOnly ? [...aliases, path] : [path, ...aliases];
  return [
    ...explicit,
    ...suffixes.map((suffix) => path + suffix),
    ...suffixes.map((suffix) => `${path}/index${suffix}`),
  ];
}

const missingTarget = new Set([
  'ERR_MODULE_NOT_FOUND',
  'ERR_UNSUPPORTED_DIR_IMPORT',
  'ERR_PACKAGE_PATH_NOT_EXPORTED',
  'ERR_PACKAGE_IMPORT_NOT_DEFINED',
]);

function resolveTarget(parentURL, candidates, conditions) {
  // Node caches by parent URL and specifier, so each condition set needs its own parent URL.
  const importer = `${parentURL}?conditions=${conditions.join(',')}`;

  // import.meta.resolve uses the plugin's location by default.
  const hooks = registerHooks({
    resolve(request, context, nextResolve) {
      const resolution =
        context.parentURL === import.meta.url
          ? { ...context, parentURL: importer, conditions }
          : context;
      return nextResolve(request, resolution);
    },
  });
  try {
    for (const candidate of candidates) {
      try {
        const url = import.meta.resolve(candidate);
        if (!url.startsWith('file:')) {
          return null;
        }
        const path = fileURLToPath(url);
        if (statSync(path, { throwIfNoEntry: false })?.isFile()) {
          return path;
        }
      } catch (error) {
        if (!missingTarget.has(error.code)) {
          throw error;
        }
      }
    }
    return null;
  } finally {
    hooks.deregister();
  }
}

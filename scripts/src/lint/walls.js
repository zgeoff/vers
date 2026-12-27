import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

const forbidden = new Set([
  'Date',
  'Intl',
  'performance',
  'crypto',
  'setTimeout',
  'setInterval',
  'clearTimeout',
  'clearInterval',
  'queueMicrotask',
  'requestAnimationFrame',
  'Promise',
  'fetch',
  'WeakRef',
  'FinalizationRegistry',
  'globalThis',
  'eval',
  'Function',
  'setImmediate',
  'Bun',
  'process',
  'window',
  'global',
  'self',
]);
const rule = {
  meta: { type: 'problem', schema: [] },
  create(context) {
    let root = dirname(context.physicalFilename);
    while (!existsSync(join(root, 'walls.json')) && dirname(root) !== root) {
      root = dirname(root);
    }
    if (!existsSync(join(root, 'walls.json'))) {
      return {};
    }
    const path = relative(root, context.physicalFilename);
    const rules = readRules(root);
    const walls = rules.walls;
    const modules = rules.modules;
    const features = rules.features;
    const names = rules.names;
    const definition = (node) => {
      if (node?.type !== 'Identifier') {
        return null;
      }
      for (let scope = context.sourceCode.getScope(node); scope !== null; scope = scope.upper) {
        const variable = scope.set.get(node.name);
        if (variable?.defs.length) {
          return variable.defs[0];
        }
      }
      return null;
    };
    const sampleCaller =
      path.startsWith('apps/workshop/') ||
      path.startsWith('testing/') ||
      /\.(?:test|spec)\.[jt]sx?$/u.test(path);
    const resolveConstant = (node) => {
      const seen = new Set();
      let value = node;
      while (value?.type === 'Identifier' && !seen.has(value)) {
        seen.add(value);
        const declaration = definition(value)?.node;
        if (declaration?.parent?.kind !== 'const' || declaration.id?.type !== 'Identifier') {
          break;
        }
        value = declaration.init;
      }
      return value;
    };
    const checkSampleAccess = (node) => {
      if (sampleCaller) {
        return;
      }
      const field = node.type === 'Property' ? node.key : node.property;
      const key =
        node.computed && field.type === 'Identifier'
          ? resolveConstant(field)?.value
          : (field.name ?? field.value);
      if (key !== 'buildFightSample') {
        return;
      }
      const receiver = node.type === 'Property' ? node.parent.parent.init : node.object;
      const value = resolveConstant(receiver);
      if (
        value?.type === 'ObjectExpression' &&
        value.properties.some(
          (property) =>
            property.type === 'Property' &&
            !property.computed &&
            (property.key.name ?? property.key.value) === key &&
            ['FunctionExpression', 'ArrowFunctionExpression'].includes(property.value.type),
        )
      ) {
        return;
      }
      if (
        receiver?.type === 'Identifier' &&
        !definition(receiver) &&
        !/rules$/iu.test(receiver.name)
      ) {
        return;
      }
      context.report({ node, message: 'Only the workshop can call the fight sample.' });
    };
    const checkRulesImport = (node) => {
      const name = node.source?.value;
      if (typeof name !== 'string') {
        return;
      }
      const target = name.startsWith('.')
        ? relative(root, resolve(dirname(context.physicalFilename), name))
        : name;
      const source = 'modules/simulation/rules/src/';
      const rulesEntry =
        target === '@vers/rules' ||
        /^modules\/simulation\/rules\/src(?:\/index(?:\.ts)?)?$/u.test(target);

      if (
        !path.startsWith('apps/workshop/') &&
        path !== `${source}workshop/index.ts` &&
        path !== `${source}run-fight-sample.test.ts` &&
        !(
          path === `${source}index.ts` &&
          node.type === 'ExportNamedDeclaration' &&
          target === `${source}run-fight-sample`
        ) &&
        (target === '@vers/rules/workshop' ||
          (!sampleCaller &&
            rulesEntry &&
            node.exportKind !== 'type' &&
            (node.type === 'ExportAllDeclaration' ||
              node.specifiers?.some((part) => {
                const field = part.imported ?? part.local;
                return (field?.name ?? field?.value) === 'buildFightSample';
              }))) ||
          /^modules\/simulation\/rules\/src\/(?:workshop|run-fight-sample)(?:[./]|$)/u.test(target))
      ) {
        context.report({ node, message: 'Only the workshop can import the fight sample.' });
      }
      if (path.startsWith('modules/simulation/avatar/') || path === `${source}index.ts`) {
        return;
      }
      const avatar =
        target === '@vers/avatar' ||
        /^modules\/simulation\/avatar\/src(?:\/index(?:\.ts)?)?$/u.test(target);
      if (
        /^modules\/simulation\/avatar\/src\/map\/build-(?:stage-input|encounter)(?:\.ts)?$/u.test(
          target,
        ) ||
        (avatar &&
          node.exportKind !== 'type' &&
          node.importKind !== 'type' &&
          (!node.specifiers ||
            node.type === 'ExportAllDeclaration' ||
            node.specifiers.some(
              (part) =>
                part.type === 'ImportNamespaceSpecifier' ||
                (part.imported ?? part.local)?.name === 'buildStageInput' ||
                (path !== `${source}run-fight-sample.ts` &&
                  (part.imported ?? part.local)?.name === 'buildEncounter'),
            )))
      ) {
        context.report({ node, message: 'Build a stage input through the versioned rules file.' });
      }
    };
    if (walls.old.some((folder) => path === folder || path.startsWith(`${folder}/`))) {
      return {
        'ObjectPattern > Property': checkSampleAccess,
        MemberExpression: checkSampleAccess,
        ImportDeclaration: checkRulesImport,
        ExportNamedDeclaration: checkRulesImport,
        ExportAllDeclaration: checkRulesImport,
        ImportExpression: checkRulesImport,
      };
    }
    const test = /\.(?:test|spec)\.[jt]sx?$/u.test(path);
    const simulation = path.startsWith('modules/simulation/') && !test;
    const offline = path.startsWith('apps/offline/') && !test;
    const screen = /^apps\/web\/src\/features\/(?<folder>[^/]+)/u.exec(path)?.[1];
    const folder = /^modules\/(?<area>simulation|online|solo)\/(?<folder>[^/]+)/u.exec(path)?.[2];
    const core = walls.core.some((directory) => path.startsWith(`${directory}/`));
    const generated = path.endsWith('.generated.ts');

    const startName = /^start(?:Game|Features|Accounts|Keys|Replay)$/u;
    const imported = (node) => definition(node)?.type === 'ImportBinding';
    const fail = (node, number, message) => {
      context.report({ node, message: `wall ${number} — ${message}` });
    };
    const checkImport = (node) => {
      const specifier = node.source?.value;
      if (typeof specifier !== 'string') {
        return;
      }
      const target = specifier.startsWith('.')
        ? relative(root, resolve(dirname(context.physicalFilename), specifier))
        : specifier;
      checkRulesImport(node);
      const name =
        /^@vers\/(?<folder>[^/]+)\/contract$|^modules\/(?:solo\/|online\/)?(?<relative>[^/]+)\/src\/contract(?:\.ts)?$/u.exec(
          target,
        );
      const owner = name?.[1] ?? name?.[2];
      if (
        !test &&
        screen &&
        owner &&
        owner !== (features.has(screen) || screen === 'accounts' ? screen : 'play')
      ) {
        fail(node, 8, `Import only the contract for ${screen}.`);
      }
      if (offline && target.startsWith('apps/web/') && specifier !== '@vers/web/screens') {
        fail(node, 3, 'Use @vers/web/screens.');
      }
      const feature =
        /^@vers\/(?<folder>[^/]+)|^modules\/(?:solo|online|simulation)\/(?<relative>[^/]+)/u.exec(
          target,
        );
      const other = feature?.[1] ?? feature?.[2];
      if (
        other &&
        features.has(other) &&
        folder !== other &&
        (!owner || folder) &&
        !generated &&
        !path.startsWith('testing/') &&
        !path.startsWith('scripts/') &&
        !path.startsWith(`adapters/${other}-`) &&
        !(test && target.endsWith('/examples'))
      ) {
        fail(node, 2, `Use a generated list instead of importing ${other}.`);
      }
      if (
        path.startsWith('adapters/') &&
        other &&
        !target.startsWith('libs/') &&
        !(owner === 'play' && /^adapters\/(?:keys-saved|replay-trusting)\//u.test(path)) &&
        modules.has(other) &&
        !path.startsWith(`adapters/${other}-`)
      ) {
        fail(node, 1, 'Import only the module that declares this port.');
      }
    };
    const checkText = (node, value) => {
      if (test || typeof value !== 'string') {
        return;
      }
      if (
        value.startsWith('ledger_') &&
        !/^(?:modules\/ownership|libs\/game-tables)\//u.test(path)
      ) {
        fail(node, 10, 'Write ownership through the ledger.');
      }
      const [name, word] = value.split('/');
      if (
        !generated &&
        (folder || core) &&
        features.has(name) &&
        name !== folder &&
        !folder?.split('-and-').includes(name)
      ) {
        fail(node, 11, `Use a joint feature to name ${name}.`);
      }
      if (
        !generated &&
        word &&
        value.split('/').length === 2 &&
        modules.has(name) &&
        !names.has(value)
      ) {
        fail(node, 12, 'Declare the figure or stat in its folder and run bun run walls --write.');
      }
    };
    const banned = (node) => {
      if (simulation) {
        fail(node, 9, 'Use deterministic synchronous operations and local state.');
      }
    };
    const allowedPart = (value, seen = new Set()) => {
      if (!value || seen.has(value)) {
        return false;
      }
      seen.add(value);
      if (value.type === 'Identifier') {
        return imported(value) || allowedPart(definition(value)?.node.init, seen);
      }
      if (value.type === 'AwaitExpression') {
        return allowedPart(value.argument, seen);
      }
      return value.type === 'CallExpression' && imported(value.callee);
    };
    const resolveBinding = (value) => {
      const seen = new Set();
      while (
        value?.type === 'Identifier' &&
        definition(value)?.type === 'Variable' &&
        !seen.has(value)
      ) {
        seen.add(value);
        value = definition(value).node.init;
      }
      return value;
    };
    const checkStart = (node) => {
      if (!offline) {
        return;
      }
      const callee = resolveBinding(node.callee);
      const member =
        callee?.type === 'MemberExpression' &&
        imported(callee.object) &&
        startName.test(callee.property.name ?? callee.property.value);
      if (!member && !startName.test(definition(callee)?.node.imported?.name ?? '')) {
        return;
      }
      for (const sent of node.arguments) {
        const argument = resolveBinding(sent) ?? sent;
        if (argument.type !== 'ObjectExpression') {
          if (!allowedPart(argument)) {
            fail(argument, 13, 'Pass imported parts to the start function.');
          }
          continue;
        }
        for (const field of argument.properties) {
          const key = field.key?.name ?? field.key?.value;
          if (
            Object.hasOwn(walls.offline.values, key) &&
            field.value?.value === walls.offline.values[key]
          ) {
            continue;
          }
          if (Object.hasOwn(walls.offline.values, key) || !allowedPart(field.value)) {
            fail(field, 13, 'Use an imported adapter or a listed offline value.');
          }
        }
      }
    };
    return {
      ImportDeclaration: checkImport,
      ExportNamedDeclaration: checkImport,
      ExportAllDeclaration: checkImport,
      ImportExpression: checkImport,
      TSImportType: checkImport,
      Literal(node) {
        checkText(node, node.value);
      },
      TemplateLiteral(node) {
        checkText(node, node.quasis[0]?.value.cooked);
      },
      Identifier(node) {
        if (
          simulation &&
          !node.parent.type.startsWith('TS') &&
          forbidden.has(node.name) &&
          !(
            node.parent.type === 'MemberExpression' &&
            node.parent.property === node &&
            !node.parent.computed
          ) &&
          !(node.parent.type === 'Property' && node.parent.key === node && !node.parent.shorthand)
        ) {
          banned(node);
        }
      },
      'ObjectPattern > Property': checkSampleAccess,
      MemberExpression(node) {
        checkSampleAccess(node);
        const name = node.property.name ?? node.property.value;
        if (
          name === 'random' ||
          name === 'localeCompare' ||
          name?.startsWith?.('toLocale') ||
          (['sort', 'toSorted'].includes(name) &&
            (!node.parent.arguments?.length || node.parent.callee !== node))
        ) {
          banned(node);
        }
      },
      AwaitExpression: banned,
      'FunctionDeclaration[async=true]': banned,
      'FunctionExpression[async=true]': banned,
      'ArrowFunctionExpression[async=true]': banned,
      VariableDeclarator(node) {
        const parent = node.parent.parent;
        if (parent.type !== 'Program' && parent.type !== 'ExportNamedDeclaration') {
          return;
        }
        const constantTuple =
          node.init?.type === 'TSAsExpression' &&
          node.init.typeAnnotation.typeName?.name === 'const' &&
          node.init.expression.type === 'ArrayExpression' &&
          !node.id.typeAnnotation;
        let initializer = node.init;
        while (
          initializer?.type === 'TSAsExpression' ||
          initializer?.type === 'TSSatisfiesExpression' ||
          initializer?.type === 'TSTypeAssertion' ||
          initializer?.type === 'TSNonNullExpression'
        ) {
          initializer = initializer.expression;
        }
        const call = initializer?.type === 'CallExpression' ? initializer.callee : undefined;
        const scalar =
          (call?.type === 'MemberExpression' && ['Number', 'Math'].includes(call.object.name)) ||
          ['Number', 'String', 'Boolean', 'BigInt', 'parseInt', 'parseFloat'].includes(call?.name);
        if (
          node.parent.kind !== 'const' ||
          (['ObjectExpression', 'ArrayExpression', 'NewExpression', 'CallExpression'].includes(
            initializer?.type,
          ) &&
            !scalar &&
            !constantTuple)
        ) {
          banned(node);
        }
      },
      CallExpression: checkStart,
    };
  },
};

export default rule;
const cached = new Map();
function readRules(root) {
  if (cached.has(root)) {
    return cached.get(root);
  }
  const walls = JSON.parse(readFileSync(join(root, 'walls.json'), 'utf8'));
  const modules = new Set([
    'device',
    'accounts',
    ...walls.core
      .filter((path) => path.startsWith('modules/'))
      .map((path) => path.split('/').at(-1)),
  ]);
  const features = new Set();
  for (const area of ['solo', 'online', 'simulation']) {
    const directory = join(root, 'modules', area);
    if (!existsSync(directory)) {
      continue;
    }
    for (const folder of readdirSync(directory)) {
      if (folder.startsWith('.') || folder === 'node_modules') {
        continue;
      }
      modules.add(folder);
      if (!walls.core.includes(`modules/${area}/${folder}`)) {
        features.add(folder);
      }
    }
  }
  const names = new Set();
  for (const file of [
    'libs/report/src/names.generated.ts',
    'modules/simulation/stats/src/names.generated.ts',
  ]) {
    if (existsSync(join(root, file))) {
      for (const match of readFileSync(join(root, file), 'utf8').matchAll(
        /['"](?<name>[^'"]+)['"]/gu,
      )) {
        names.add(match[1]);
      }
    }
  }
  const rules = { walls, modules, features, names };
  cached.set(root, rules);
  return rules;
}

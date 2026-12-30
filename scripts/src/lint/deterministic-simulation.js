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

const deterministicSimulation = {
  meta: { type: 'problem', schema: [] },
  create(context) {
    if (/\.(?:test|spec)\.[jt]sx?$/u.test(context.physicalFilename)) {
      return {};
    }

    const banned = (node) => {
      context.report({
        node,
        message: 'Use deterministic synchronous operations and local state.',
      });
    };

    return {
      Identifier(node) {
        if (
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
      MemberExpression(node) {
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
    };
  },
};

export default deterministicSimulation;

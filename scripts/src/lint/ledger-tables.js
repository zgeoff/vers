const ledgerTables = {
  meta: { type: 'problem', schema: [] },
  create(context) {
    const path = context.physicalFilename;
    if (
      /\.(?:test|spec)\.[jt]sx?$/u.test(path) ||
      /\/(?:modules\/ledger|(?<!libs\/)testing)\//u.test(path)
    ) {
      return {};
    }

    const checkText = (node, value) => {
      if (typeof value === 'string' && /\bledger_/iu.test(value)) {
        context.report({ node, message: 'Write ownership through the ledger.' });
      }
    };

    return {
      Literal(node) {
        checkText(node, node.value);
      },
      TemplateLiteral(node) {
        for (const quasi of node.quasis) {
          checkText(quasi, quasi.value.cooked);
        }
      },
    };
  },
};

export default ledgerTables;

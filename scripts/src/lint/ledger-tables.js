const ledgerTables = {
  meta: { type: 'problem', schema: [] },
  create(context) {
    const path = context.physicalFilename;
    if (
      /\.(?:test|spec)\.[jt]sx?$/u.test(path) ||
      /\/(?:modules\/ownership|libs\/game-tables)\//u.test(path)
    ) {
      return {};
    }

    const checkText = (node, value) => {
      if (typeof value === 'string' && value.startsWith('ledger_')) {
        context.report({ node, message: 'Write ownership through the ledger.' });
      }
    };

    return {
      Literal(node) {
        checkText(node, node.value);
      },
      TemplateLiteral(node) {
        checkText(node, node.quasis[0]?.value.cooked);
      },
    };
  },
};

export default ledgerTables;

import type { Engine } from '@vers/sqlite';

const emptied = [
  'ledger_holds',
  'ledger_items',
  'ledger_balances',
  'ledger_batches',
  'ledger_faucets',
];

export function removeOwnership(all: Engine['all']) {
  for (const table of emptied) {
    all(`DELETE FROM ${table}`, []);
  }
}

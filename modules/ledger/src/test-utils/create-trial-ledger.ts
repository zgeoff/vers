import type { SQLiteFile } from '@vers/sqlite';
import { createLedger } from '../index';
import type { LedgerPorts } from '../index';

export function createTrialLedger(
  file: SQLiteFile,
  ports = createPorts(),
  now: () => number = () => 1,
) {
  const ledger = createLedger(file, ports, {
    limits: { market: [{ name: 'gold', amount: 10 }] },
    retired: ['old'],
    clock: { now },
    statNames: ['fight/damage', 'fight/life'],
  });

  return ledger;
}

export function createPorts() {
  const ports: LedgerPorts = {
    readCounted: (name) => ({ name, title: name, trades: true, most: 100 }),
    readCraftKey: () => Promise.resolve({ kind: 'key' as const, key: new Uint8Array(32) }),
    makeCrafted: (input) => ({
      kind: 'made',
      item: { ...input.item, id: 'new', madeFrom: [input.item.id] },
    }),
    findAccountID: (id) => `${id}-account`,
    isSigned: (yes) => Promise.resolve(yes.signature === 'ok'),
    createGrantID: () => crypto.randomUUID().replaceAll('-', ''),
    readInUse: () => [],
  };

  return ports;
}

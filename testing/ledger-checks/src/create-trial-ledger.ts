import { createLedger } from '@vers/ledger';
import type { LedgerPorts } from '@vers/ledger';
import type { SQLiteFile } from '@vers/sqlite';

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
    isSigned: (yes) => Promise.resolve(yes.signature === 'ok'),
    createGrantID: () => crypto.randomUUID().replaceAll('-', ''),
    readInUse: () => [],
  };

  return ports;
}

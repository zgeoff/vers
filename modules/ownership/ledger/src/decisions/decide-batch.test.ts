import { expect, test } from 'bun:test';
import { registerLedgerCases } from '../test-utils/register-ledger-cases';
import { collectGear } from './collect-gear';
import { decideBatch } from './decide-batch';
import { findRight } from './find-right';

test.each(
  registerLedgerCases({ expect, decideBatch, readGear: collectGear, readRight: findRight }),
)('it checks $name', (entry) => {
  entry.run();
});

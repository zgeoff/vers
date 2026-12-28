import type { SQLiteFile } from '@vers/sqlite';
import { decideBatch } from '../../../modules/ownership/ledger/src/decisions/decide-batch';
import {
  checkStoredBatch,
  seedLedger,
} from '../../../modules/ownership/ledger/src/test-utils/check-stored-batch';
import { checkLedger } from './check-ledger';

export async function runStoredSeed(file: SQLiteFile, seed: number) {
  const attempts: Array<Parameters<typeof decideBatch>> = [];

  const result = checkLedger(
    (state, context, input) => {
      attempts.push([state, context, input]);

      return decideBatch(state, context, input);
    },
    [seed],
  );

  const [first] = attempts;

  if (!first) {
    throw new Error('Empty seed');
  }

  seedLedger(file, first[0]);

  for (const attempt of attempts) {
    await checkStoredBatch(file, ...attempt);
  }

  return result;
}

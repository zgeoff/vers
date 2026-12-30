import { openFile } from '@vers/sqlite';
import type { Engine, SQLiteFile } from '@vers/sqlite';
import { decideBatch } from '../decisions/decide-batch';
import { checkLedger } from './check-ledger';
import { checkStoredBatch, seedLedger } from './check-stored-batch';
import { ledgerShape } from './ledger-shape';

export async function runStoredSeed(engine: Engine, seed: number) {
  const opened = openFile(engine, ledgerShape);

  if (opened.kind !== 'opened') {
    throw new Error(opened.kind);
  }

  try {
    return await checkSeed(opened.file, seed);
  } finally {
    opened.file.close();
  }
}

async function checkSeed(file: SQLiteFile, seed: number) {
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

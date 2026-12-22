import * as db from '../../db';
import { os } from '../os';
import { findLivePendingTransaction } from './find-live-pending-transaction';

const MAX_STEP_UP_ATTEMPTS = 5;

export const reserveAttempt = os.stepUp.reserveAttempt.handler(async (opts) => {
  const row = findLivePendingTransaction(opts.input.id);

  if (row === undefined || row.attempts >= MAX_STEP_UP_ATTEMPTS) {
    throw opts.errors.NOT_FOUND({ data: {} });
  }

  const attempts = row.attempts + 1;

  await db.pendingTransactionCollection.update(row, {
    data(record) {
      record.attempts = attempts;
    },
  });

  return { attemptsRemaining: MAX_STEP_UP_ATTEMPTS - attempts };
});

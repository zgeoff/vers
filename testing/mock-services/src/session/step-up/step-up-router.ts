import { consumeGrant } from './consume-grant';
import { consumePendingTransaction } from './consume-pending-transaction';
import { createPendingTransaction } from './create-pending-transaction';
import { reserveAttempt } from './reserve-attempt';

export const stepUpRouter = {
  consumeGrant,
  consumePendingTransaction,
  createPendingTransaction,
  reserveAttempt,
};

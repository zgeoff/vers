import { isDefinedError, safe } from '@orpc/client';
import { getRequestIP } from '@tanstack/react-start/server';
import { SecureActionSchema } from '@vers/accounts-contract';
import * as z from 'zod';
import { recordStepUpFailure } from '../metrics/record-step-up-failure';
import { sessionClient } from '../rpc/clients/session-client';
import { verificationClient } from '../rpc/clients/verification-client';
import { readAuthSession } from './read-auth-session';
import type { VerifyStepUpInput, VerifyStepUpResult } from './types';

export const VerifyStepUpInputSchema = z.object({
  action: SecureActionSchema,
  code: z.string().length(6, 'Invalid code'),
  target: z.string().min(1),
  transactionID: z.string().min(1),
});

export async function verifyStepUpHandler(input: VerifyStepUpInput): Promise<VerifyStepUpResult> {
  const [reserveError, reserved] = await safe(
    sessionClient.stepUp.reserveAttempt({ id: input.transactionID }),
  );

  if (reserveError) {
    if (isDefinedError(reserveError) && reserveError.code === 'NOT_FOUND') {
      return { status: 'transaction-gone' };
    }

    throw reserveError;
  }

  const attemptsRemaining = reserved.attemptsRemaining;

  const authSession = await readAuthSession();

  // a check counts as the code's use, so it runs only for the signed-in player's own target
  if (input.target !== authSession.userID) {
    recordStepUpFailure();

    return { attemptsRemaining, status: 'invalid-code' };
  }

  const [codeError] = await safe(
    verificationClient.verifyCode({ code: input.code, target: input.target, type: '2fa' }),
  );

  if (codeError) {
    if (!isDefinedError(codeError)) {
      throw codeError;
    }

    recordStepUpFailure();

    const status = codeError.code === 'CODE_ALREADY_USED' ? 'code-already-used' : 'invalid-code';

    return { attemptsRemaining, status };
  }

  const sessionID = authSession.sessionID ?? null;

  const [consumeError, grant] = await safe(
    sessionClient.stepUp.consumePendingTransaction({
      action: input.action,
      id: input.transactionID,
      ipAddress: getRequestIP() ?? '0.0.0.0',
      sessionID,
      target: input.target,
    }),
  );

  if (consumeError) {
    // a mismatch burns the transaction, so no later code can use it either
    if (
      isDefinedError(consumeError) &&
      (consumeError.code === 'NOT_FOUND' || consumeError.code === 'TRANSACTION_MISMATCH')
    ) {
      return { status: 'transaction-gone' };
    }

    throw consumeError;
  }

  return { status: 'verified', token: grant.token };
}

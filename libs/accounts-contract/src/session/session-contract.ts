import { openapi } from '@orpc/openapi';
import { authedRoute, defineErrors, publicRoute } from '@vers/contract-base';
import * as z from 'zod';
import { PendingTransactionDataSchema } from './pending-transaction-data-schema';
import { SecureActionSchema } from './secure-action-schema';
import { SessionDataSchema } from './session-data-schema';
import { SessionTokensSchema } from './session-tokens-schema';
import { SigningKeySetSchema } from './signing-key-set-schema';

const TransactionMismatchDataSchema = z.object({
  field: z.enum(['action', 'ipAddress', 'sessionID', 'target']),
});

export const sessionContract = {
  createSession: publicRoute
    .meta(openapi({ method: 'POST', path: '/sessions', summary: 'Create a session' }))
    .input(
      z.object({
        expiresAt: z.coerce.date<Date | string>().optional(),
        ipAddress: z.string(),
        passwordVersion: z.int(),
        rememberMe: z.boolean().optional(),
        userID: z.string(),
      }),
    )
    .output(SessionDataSchema)
    .errors(
      defineErrors({
        PASSWORD_CHANGED: {
          data: z.object({}),
          message: 'The password changed after it was checked',
        },
      }),
    ),

  deleteSession: authedRoute
    .meta(
      openapi({ method: 'DELETE', path: '/sessions/me', summary: "Delete the caller's session" }),
    )
    .input(z.object({ id: z.string() }))
    .output(z.object({})),

  getSession: authedRoute
    .meta(
      openapi({ method: 'GET', path: '/sessions/me', summary: "Get one of the caller's sessions" }),
    )
    .input(z.object({ id: z.string() }))
    .output(SessionDataSchema.nullable()),

  getSessions: authedRoute
    .meta(openapi({ method: 'GET', path: '/sessions', summary: "List the caller's sessions" }))
    .input(z.object({}))
    .output(z.array(SessionDataSchema)),

  getSigningKeys: publicRoute
    .meta(
      openapi({
        method: 'GET',
        path: '/sessions/signing-keys',
        summary: 'List the public keys session tokens verify against',
      }),
    )
    .input(z.object({}))
    .output(SigningKeySetSchema),

  refreshTokens: publicRoute
    .meta(openapi({ method: 'POST', path: '/sessions/refresh', summary: 'Rotate session tokens' }))
    .input(z.object({ id: z.string(), refreshToken: z.string() }))
    .output(SessionTokensSchema)
    .errors(
      defineErrors({
        NOT_FOUND: { data: z.object({}), message: 'Session not found' },
        REFRESH_TOKEN_REUSED: {
          data: z.object({}),
          message: 'Refresh token has already been used',
        },
        SESSION_EXPIRED: {
          data: z.object({}),
          message: 'Session has expired',
        },
      }),
    ),

  stepUp: {
    consumeGrant: publicRoute
      .meta(
        openapi({
          method: 'POST',
          path: '/sessions/step-up/grants/consume',
          summary: 'Redeem a step-up grant once for the action, target, and session it names',
        }),
      )
      .input(
        z.object({
          action: SecureActionSchema,
          sessionID: z.string().nullable(),
          target: z.string(),
          token: z.string(),
        }),
      )
      .output(z.object({ consumed: z.boolean() })),

    consumePendingTransaction: publicRoute
      .meta(
        openapi({
          method: 'POST',
          path: '/sessions/step-up/pending-transactions/{id}/consume',
          summary: 'Atomically consume a pending step-up transaction and issue its grant',
        }),
      )
      .input(
        z.object({
          action: SecureActionSchema,
          id: z.string(),
          ipAddress: z.string(),
          sessionID: z.string().nullable(),
          target: z.string(),
        }),
      )
      .output(z.object({ token: z.string() }))
      .errors(
        defineErrors({
          NOT_FOUND: { data: z.object({}), message: 'Pending transaction not found' },
          TRANSACTION_MISMATCH: {
            data: TransactionMismatchDataSchema,
            message: 'Pending transaction does not match the consuming request',
          },
        }),
      ),

    createPendingTransaction: publicRoute
      .meta(
        openapi({
          method: 'POST',
          path: '/sessions/step-up/pending-transactions',
          summary: 'Create a pending step-up transaction',
        }),
      )
      .input(
        z.object({
          action: SecureActionSchema,
          id: z.string(),
          ipAddress: z.string(),
          sessionID: z.string().nullable(),
          target: z.string(),
        }),
      )
      .output(PendingTransactionDataSchema)
      .errors(
        defineErrors({
          CONFLICT: {
            data: z.object({}),
            message: 'A pending transaction with that id already exists',
          },
        }),
      ),

    getPendingTransaction: publicRoute
      .meta(
        openapi({
          method: 'GET',
          path: '/sessions/step-up/pending-transactions/{id}',
          summary: 'Get a pending step-up transaction',
        }),
      )
      .input(z.object({ id: z.string() }))
      .output(PendingTransactionDataSchema.nullable()),

    recordFailedAttempt: publicRoute
      .meta(
        openapi({
          method: 'POST',
          path: '/sessions/step-up/pending-transactions/{id}/attempts',
          summary: 'Record a failed step-up verification attempt',
        }),
      )
      .input(z.object({ id: z.string() }))
      .output(z.object({ attemptsRemaining: z.int() }))
      .errors(
        defineErrors({
          NOT_FOUND: { data: z.object({}), message: 'Pending transaction not found' },
        }),
      ),

    reserveAttempt: publicRoute
      .meta(
        openapi({
          method: 'POST',
          path: '/sessions/step-up/pending-transactions/{id}/reserve-attempt',
          summary: 'Atomically reserve one verification attempt before its code is checked',
        }),
      )
      .input(z.object({ id: z.string() }))
      .output(z.object({ attemptsRemaining: z.int() }))
      .errors(
        defineErrors({
          NOT_FOUND: {
            data: z.object({}),
            message: 'Pending transaction not found, or no attempts left',
          },
        }),
      ),
  },

  verifySession: publicRoute
    .meta(
      openapi({
        method: 'POST',
        path: '/sessions/verify',
        summary: 'Complete a 2FA-gated login, signing the user out of every other session',
      }),
    )
    .input(z.object({ id: z.string() }))
    .output(SessionTokensSchema)
    .errors(
      defineErrors({
        NOT_FOUND: { data: z.object({}), message: 'Session not found' },
      }),
    ),
};

export type SessionContract = typeof sessionContract;

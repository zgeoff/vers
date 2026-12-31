import { COMMON_ERROR_STATUSES } from '@orpc/client';
import { ORPCError } from '@orpc/server';
import type { AnyRouter } from '@orpc/server';
import { RPCHandler } from '@orpc/server/fetch';
import { ReplacedError } from '@vers/sqlite';
import type { ReportError } from '../types';

interface CallContext {
  readonly reportError?: ReportError | undefined;
  readonly [value: string]: unknown;
}

export function createCallHandler(router: AnyRouter) {
  return new RPCHandler<CallContext>(router, {
    errorStatuses: { ...COMMON_ERROR_STATUSES, APP_OUTDATED: 426 },
    clientInterceptors: [
      async (options) => {
        try {
          return await options.next();
        } catch (error) {
          if (error instanceof ReplacedError) {
            throw new ORPCError('SERVICE_UNAVAILABLE', { cause: error });
          }

          // a refusal is an answer, and the reply to any other error says nothing about its cause
          if (!(error instanceof ORPCError) || error.code === 'INTERNAL_SERVER_ERROR') {
            options.context.reportError?.(error);
          }

          throw error;
        }
      },
    ],
  });
}

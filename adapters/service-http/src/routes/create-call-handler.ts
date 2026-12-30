import { ORPCError } from '@orpc/server';
import type { AnyRouter } from '@orpc/server';
import { RPCHandler } from '@orpc/server/fetch';
import { ReplacedError } from '@vers/sqlite';

export function createCallHandler(router: AnyRouter) {
  return new RPCHandler(router, {
    clientInterceptors: [
      async (options) => {
        try {
          return await options.next();
        } catch (error) {
          throw error instanceof ReplacedError
            ? new ORPCError('SERVICE_UNAVAILABLE', { cause: error })
            : error;
        }
      },
    ],
  });
}

import type { AnyRouter } from '@orpc/server';
import type { CallingService } from '@vers/caller';
import { createCallHandler } from './create-call-handler';
import type { ServiceRoutes } from './types';

export function createServiceRoutes<Router extends Record<string, AnyRouter>>(
  router: Router,
  callers: Readonly<Record<keyof Router & string, ReadonlyArray<CallingService>>>,
): ServiceRoutes {
  const handler = createCallHandler(router);

  const allowed = new Map<string, ReadonlyArray<CallingService>>(Object.entries(callers));

  return {
    handleServiceCall: async (request, from, reportError) => {
      const call = new URL(request.url).pathname.slice('/services/'.length);

      if (allowed.get(call)?.includes(from) !== true) {
        return new Response(null, { status: 403 });
      }

      const result = await handler.handle(request, {
        prefix: '/services',
        context: { reportError },
      });

      return result.matched ? result.response : new Response(null, { status: 404 });
    },
  };
}

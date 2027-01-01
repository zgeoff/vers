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
    handleServiceCall: async (request, caller, reportError) => {
      // a call, or a group of calls that the same services may make
      const [name = ''] = new URL(request.url).pathname.slice('/services/'.length).split('/');

      if (allowed.get(name)?.includes(caller.from) !== true) {
        return new Response(null, { status: 403 });
      }

      const result = await handler.handle(request, {
        prefix: '/services',
        context: {
          actingUserID: caller.player?.accountID ?? null,
          actingSessionID: caller.player?.sessionID ?? null,
          reportError,
        },
      });

      return result.matched ? result.response : new Response(null, { status: 404 });
    },
  };
}

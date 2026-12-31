import type { AnyRouter } from '@orpc/server';
import { createCallHandler } from './create-call-handler';
import type { PlayerRoutes } from './types';

export function createPlayerRoutes(router: AnyRouter): PlayerRoutes {
  const handler = createCallHandler(router);

  return {
    handlePlayerCall: async (request, player) => {
      const result = await handler.handle(request, { prefix: '/players', context: { player } });

      return result.matched ? result.response : new Response(null, { status: 404 });
    },
  };
}

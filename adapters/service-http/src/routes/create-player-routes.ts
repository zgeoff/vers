import type { AnyRouter } from '@orpc/server';
import { RPCHandler } from '@orpc/server/fetch';
import type { PlayerRoutes } from './types';

export function createPlayerRoutes(router: AnyRouter): PlayerRoutes {
  const handler = new RPCHandler(router);

  return {
    handlePlayerCall: async (request, player) => {
      const result = await handler.handle(request, { prefix: '/players', context: { player } });

      return result.matched ? result.response : new Response(null, { status: 404 });
    },
  };
}

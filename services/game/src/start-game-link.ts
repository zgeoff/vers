import type { GameParts, Sessions } from '@vers/play';
import { createPlayerRoutes, createServiceRoutes } from '@vers/service-http';
import type { startListener } from '@vers/service-http';
import { serviceCallers } from './constants';
import { createPlayersRouter } from './create-players-router';
import { createServicesRouter } from './create-services-router';
import { createToolsRouter } from './create-tools-router';

type HTTPLink = Parameters<Parameters<typeof startListener>[1]>[0];

// Serves the game's calls to players, to the other services and to the tools over HTTP.
export function startGameLink(
  link: HTTPLink,
  readSession: Sessions['readSession'],
): GameParts['link'] {
  return {
    open: (calls) => {
      const players = createPlayersRouter(calls.players, readSession);
      const services = createServicesRouter(calls.services);
      const tools = createToolsRouter(calls.tools);

      return link.open({
        ...createPlayerRoutes(players),
        ...createServiceRoutes({ ...services, ...tools }, serviceCallers),
      });
    },
  };
}

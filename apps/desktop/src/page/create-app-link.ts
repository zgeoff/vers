import { createORPCClient } from '@orpc/client';
import { RPCLink } from '@orpc/client/message-port';
import type { Clock } from '@zgeoff/std';
import type { AppState } from '../app-calls/app-contract';
import type { AppClient, AppPort } from '../app-calls/types';

interface AppLink {
  // takes the next port to the program, once the last one has closed
  readonly connect: (port: AppPort) => void;

  // asks once, and answers the fallback when the program ends first
  readonly ask: <Answer>(
    send: (app: AppClient) => Promise<Answer>,
    fallback: Answer,
  ) => Promise<Answer>;

  // asks each next program too, until one has answered
  readonly askUntilAnswered: <Answer>(send: (app: AppClient) => Promise<Answer>) => Promise<Answer>;

  // each state of the app, from every program of this page
  readonly follow: (onState: (state: AppState) => void) => Promise<never>;
}

interface Connection {
  readonly app: AppClient;
  isOpen: boolean;
}

// keeps a call that fails at once from asking without a pause
const RETRY_MS = 250;

// The page's calls of the app around the game, over the same program as its device.
export function createAppLink(clock: Pick<Clock, 'sleep'>): AppLink {
  let connecting = Promise.withResolvers<Connection>();

  const askUntilAnswered: AppLink['askUntilAnswered'] = async (send) => {
    for (;;) {
      const used = await connecting.promise;

      try {
        return await send(used.app);
      } catch (error) {
        if (used.isOpen) {
          throw error;
        }

        await clock.sleep(RETRY_MS);
      }
    }
  };

  return {
    connect: (port) => {
      const opened: Connection = {
        app: createORPCClient<AppClient>(new RPCLink({ port })),
        isOpen: true,
      };

      port.addEventListener('close', () => {
        opened.isOpen = false;
        connecting = Promise.withResolvers();
      });

      connecting.resolve(opened);
    },
    ask: async (send, fallback) => {
      const used = await connecting.promise;

      try {
        return await send(used.app);
      } catch (error) {
        if (used.isOpen) {
          throw error;
        }

        return fallback;
      }
    },
    askUntilAnswered,
    follow: async (onState) => {
      for (;;) {
        await askUntilAnswered(async (app) => {
          for await (const state of await app.watch()) {
            onState(state);
          }
        });

        await clock.sleep(RETRY_MS);
      }
    },
  };
}

import type { ClientContext } from '@orpc/client';
import { ORPCError } from '@orpc/client';
import type { RPCLink } from '@orpc/client/fetch';
import type { ActingPlayer } from '@vers/caller';
import { signServiceToken } from '@vers/caller';
import type { ServiceClientOptions } from '@vers/caller/service-client';
import { buildRPCLink } from '@vers/contract-base';
import { buildTraceparent, createTraceContext } from '@vers/trace';

const TIMEOUT_MS = 5000;

// keeps each typed error of the contract, because the sign-in pages act on them
export function createSignInLink<Context extends ClientContext>(
  options: ServiceClientOptions,
  readPlayer: (context: Context) => ActingPlayer | Promise<ActingPlayer | null> | null,
): RPCLink<Context> {
  return buildRPCLink<Context>({
    origin: options.origin,
    url: '/services',
    headers: async (call) => {
      const player = await readPlayer(call.context);

      const token = await signServiceToken({
        from: options.from,
        to: 'accounts',
        privateKey: options.privateKey,
        nowMs: options.clock.now(),
        player: player ?? undefined,
      });

      return {
        authorization: `Bearer ${token}`,
        traceparent: buildTraceparent(createTraceContext(options.readTrace())),
      };
    },
    fetch: async (url, init) => {
      try {
        const reply = await options.send(new Request(url, init), TIMEOUT_MS);
        const body = await reply.arrayBuffer();

        return new Response(body, { status: reply.status, headers: [...reply.headers] });
      } catch (error) {
        throw new ORPCError('SERVICE_UNAVAILABLE', { cause: error });
      }
    },
  });
}

import { ORPCError, ResponseError } from '@orpc/client';
import { RPCLink } from '@orpc/client/fetch';
import type { RouterContract } from '@orpc/contract';
import { ResponseValidationLinkPlugin } from '@orpc/contract/plugins';
import { buildTraceparent, createTraceContext } from '@vers/trace';
import { NoReplyError } from '../no-reply-error';
import { signServiceToken } from '../sign-service-token';
import type { Health } from '../types';
import type { ServiceClientOptions } from './types';

interface Peer {
  readonly to: Health['service'];
  readonly timeoutMs: number;
}

export function createServiceLink(
  contract: RouterContract,
  peer: Peer,
  options: ServiceClientOptions,
) {
  const sendCall = async (url: string, init: RequestInit, call: string) => {
    const token = await signServiceToken({
      from: options.from,
      to: peer.to,
      privateKey: options.privateKey,
      nowMs: options.clock.now(),
    });

    const trace = createTraceContext(options.readTrace());

    const headers = new Headers(init.headers);

    headers.set('authorization', `Bearer ${token}`);
    headers.set('traceparent', buildTraceparent(trace));

    const request = new Request(url, { ...init, headers, redirect: 'error' });

    const reply = await readReply(request, peer, options.send);

    if (reply.status >= 500) {
      throw new NoReplyError(`${peer.to} failed ${call} (${reply.status})`);
    }

    if (reply.status >= 400) {
      throw new Error(`${peer.to} refused ${call} (${reply.status})`);
    }

    return reply;
  };

  return new RPCLink({
    origin: options.origin,
    url: '/services',
    fetch: (url, init, _options, path) => sendCall(url, init, path.join('.')),
    plugins: [new ResponseValidationLinkPlugin(contract)],
    interceptors: [
      async (call) => {
        try {
          return await call.next();
        } catch (error) {
          throw isInvalidReply(error)
            ? new NoReplyError(`${peer.to} sent an invalid reply`, { cause: error })
            : error;
        }
      },
    ],
  });
}

async function readReply(request: Request, peer: Peer, send: ServiceClientOptions['send']) {
  try {
    const response = await send(request, peer.timeoutMs);
    const body = await response.text();

    return new Response(body, { status: response.status, headers: response.headers });
  } catch (error) {
    throw new NoReplyError(`${peer.to} sent no reply`, { cause: error });
  }
}

// a refusal never gets here, because `sendCall` throws it before the reply is decoded
function isInvalidReply(error: unknown) {
  return (
    error instanceof ORPCError || error instanceof ResponseError || error instanceof SyntaxError
  );
}

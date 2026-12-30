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

    const reply = await waitForReply(peer, () => options.send(request, peer.timeoutMs));

    if (reply.status >= 400 && reply.status < 500) {
      throw new Error(`${peer.to} refused ${call} (${reply.status})`);
    }

    if (reply.status !== 200) {
      throw new NoReplyError(`${peer.to} failed ${call} (${reply.status})`);
    }

    const body = await waitForReply(peer, () => reply.text());

    // oRPC picks a decoder from the headers, and every contract between services answers in JSON
    return new Response(body, { headers: { 'content-type': 'application/json' } });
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

async function waitForReply<Part>(peer: Peer, read: () => Promise<Part>) {
  try {
    return await read();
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

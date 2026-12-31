import { RPCLink } from '@orpc/client/fetch';
import type { RouterContract } from '@orpc/contract';
import { ResponseValidationLinkPlugin } from '@orpc/contract/plugins';
import { APP_NUMBER } from '@vers/game-contract/constants';
import { CallStatusError } from './call-status-error';
import type { LinkOptions } from './types';

const replyTimeoutMs = 15_000;

export function createPlayerLink(contract: RouterContract, options: LinkOptions) {
  const target = new URL(options.url);

  const sendRequest = async (request: Request) => {
    const reply = await options.send(request);

    if (reply.status !== 200) {
      throw new CallStatusError(reply.status);
    }

    const body = await reply.text();

    // oRPC picks a decoder from the headers, and every contract here answers in JSON
    return new Response(body, { headers: { 'content-type': 'application/json' } });
  };

  const sendCall = async (address: string, init: RequestInit) => {
    const headers = new Headers(init.headers);

    headers.set('x-vers-app', String(APP_NUMBER));

    const controller = new AbortController();

    const request = new Request(address, {
      ...init,
      headers,
      credentials: 'omit',
      redirect: 'error',
      signal: controller.signal,
    });

    const late = Promise.withResolvers<never>();

    const cancel = options.clock.schedule(() => {
      controller.abort();
      late.reject(new Error('The game sent no answer in time'));
    }, replyTimeoutMs);

    try {
      // the race also covers the time that `send` takes to get a token, which no signal reaches
      return await Promise.race([sendRequest(request), late.promise]);
    } finally {
      cancel();
    }
  };

  return new RPCLink({
    origin: target.origin,
    url: `/${target.pathname.slice(1)}`,
    fetch: sendCall,
    plugins: [new ResponseValidationLinkPlugin(contract)],
  });
}

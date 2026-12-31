import { RPCLink } from '@orpc/client/fetch';
import type { RouterContract } from '@orpc/contract';
import { ResponseValidationLinkPlugin } from '@orpc/contract/plugins';
import { APP_NUMBER } from '@vers/game-contract/constants';
import { CallStatusError } from './call-status-error';
import { sendInTime } from './send-in-time';
import type { LinkOptions } from './types';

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

  const sendCall = (address: string, init: RequestInit) => {
    const headers = new Headers(init.headers);

    headers.set('x-vers-app', String(APP_NUMBER));

    return sendInTime({ clock: options.clock, send: sendRequest }, address, {
      ...init,
      headers,
      credentials: 'omit',
      redirect: 'error',
    });
  };

  return new RPCLink({
    origin: target.origin,
    url: `/${target.pathname.slice(1)}`,
    fetch: sendCall,
    plugins: [new ResponseValidationLinkPlugin(contract)],
  });
}

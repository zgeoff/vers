import { RPCLink } from '@orpc/client/fetch';
import type { RouterContract } from '@orpc/contract';
import { ResponseValidationLinkPlugin } from '@orpc/contract/plugins';
import { APP_NUMBER } from '@vers/device';
import { CallStatusError } from './call-status-error';

export function createPlayerLink(
  contract: RouterContract,
  url: string,
  send: (request: Request) => Promise<Response>,
) {
  const target = new URL(url);

  const sendCall = async (address: string, init: RequestInit) => {
    const headers = new Headers(init.headers);

    headers.set('x-vers-app', String(APP_NUMBER));

    const request = new Request(address, {
      ...init,
      headers,
      credentials: 'omit',
      redirect: 'error',
    });

    const reply = await send(request);

    if (reply.status !== 200) {
      throw new CallStatusError(reply.status);
    }

    const body = await reply.text();

    // oRPC picks a decoder from the headers, and every contract here answers in JSON
    return new Response(body, { headers: { 'content-type': 'application/json' } });
  };

  return new RPCLink({
    origin: target.origin,
    url: `/${target.pathname.slice(1)}`,
    fetch: sendCall,
    plugins: [new ResponseValidationLinkPlugin(contract)],
  });
}

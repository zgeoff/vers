import type { ClientContext } from '@orpc/client';
import type { RPCLinkOptions } from '@orpc/client/fetch';

type LinkFetch<T extends ClientContext> = NonNullable<RPCLinkOptions<T>['fetch']>;

export function makeLinkFetch<T extends ClientContext>(
  send: LinkFetch<T> = (url, init) => fetch(url, init),
): LinkFetch<T> {
  return async (url, init, options, path) => {
    const response = await send(url, { ...init, redirect: 'manual' }, options, path);

    // the link decodes any status under 400 as a success, so a redirect with no body would
    // resolve the call with an undefined output
    if (response.status >= 300 && response.status < 400) {
      throw new Error(`unexpected redirect response with status ${response.status}`);
    }

    return response;
  };
}

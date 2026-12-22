import type { ClientContext } from '@orpc/client';
import type { RPCLinkOptions } from '@orpc/client/fetch';

type LinkFetch<T extends ClientContext> = NonNullable<RPCLinkOptions<T>['fetch']>;

export function makeLinkFetch<T extends ClientContext>(
  send: LinkFetch<T> = (url, init) => fetch(url, init),
): LinkFetch<T> {
  return (url, init, options, path) => send(url, { ...init, redirect: 'manual' }, options, path);
}

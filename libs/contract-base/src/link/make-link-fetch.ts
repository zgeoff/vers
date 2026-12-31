import type { ClientContext } from '@orpc/client';
import type { LinkFetch } from './types';

export function makeLinkFetch<T extends ClientContext>(send: LinkFetch<T>): LinkFetch<T> {
  return (url, init, options, path) => send(url, { ...init, redirect: 'manual' }, options, path);
}

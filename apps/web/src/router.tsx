import { createRouter } from '@tanstack/react-router';
import { createIsomorphicFn } from '@tanstack/react-start';
import { getRequestHeader } from '@tanstack/react-start/server';
import { routeTree } from './routeTree.gen';
import { CSP_NONCE_HEADER } from './server/csp-nonce-header';
import { getRouterOptions } from './shared/get-router-options';
import { startRouterContext } from './start-router-context';

// The secure-headers middleware stamps this onto the request before the SSR handler runs; reading
// it back is the only way this isomorphic factory can recover a per-request value, since it has
// no other channel into request middleware context.
const getCSPNonce = createIsomorphicFn()
  .server(() => getRequestHeader(CSP_NONCE_HEADER))
  .client(() => {
    // no request middleware on the client to have stamped a nonce
  });

export function getRouter() {
  const nonce = getCSPNonce();

  return createRouter({
    context: startRouterContext(),

    // the type that panda.config.ts gives the quick cross-fade
    defaultViewTransition: { types: ['same-scene'] },
    ...getRouterOptions(routeTree),
    // `exactOptionalPropertyTypes` rejects an explicit `nonce: undefined`, so the property is
    // omitted entirely on the client rather than set to `undefined`.
    ...(nonce !== undefined && { ssr: { nonce } }),
  });
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}

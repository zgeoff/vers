import { verifyCaller } from '@vers/caller';
import type { PublicKeys } from '@vers/caller';
import type { Clock } from '@zgeoff/std';
import type { ServiceRoutes } from './types';

interface HandlerDeps {
  readonly clock: Clock;
  readonly publicKeys: PublicKeys;
  readonly routes: ServiceRoutes;
  readonly reportError: (error: unknown) => void;
  readonly reportRefusal: (path: string) => void;
}

export function createServiceCallHandler(deps: HandlerDeps) {
  return async (request: Request): Promise<Response> => {
    const caller = await verifyCaller(request, {
      publicKeys: deps.publicKeys,
      to: 'accounts',
      nowMs: deps.clock.now(),
    });

    if (caller.kind !== 'service') {
      deps.reportRefusal(new URL(request.url).pathname);

      return new Response(null, { status: 401 });
    }

    return deps.routes.handleServiceCall(request, caller, deps.reportError);
  };
}

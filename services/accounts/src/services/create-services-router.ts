import { ORPCError, implement } from '@orpc/server';
import { servicesContract } from '@vers/accounts-contract';
import { reportUnexpectedError } from '@vers/service-runtime';
import { checkSession } from './handlers/check-session';
import { createAppCode } from './handlers/create-app-code';
import { createPlayerToken } from './handlers/create-player-token';
import { signYes } from './handlers/sign-yes';
import { swapAppCode } from './handlers/swap-app-code';
import type { ServiceCallDeps } from './types';

export function createServicesRouter(deps: ServiceCallDeps) {
  const file = deps.file;
  const now = deps.clock.now;

  const os = implement(servicesContract).use(async (options) => {
    try {
      return await options.next();
    } catch (error) {
      if (!(error instanceof ORPCError)) {
        reportUnexpectedError(error);
      }

      throw error;
    }
  });

  return {
    readSession: os.readSession.handler((call) => checkSession(file, call.input, now())),
    readToken: os.readToken.handler((call) => createPlayerToken(deps, call.input)),
    signYes: os.signYes.handler((call) => signYes(deps, call.input)),
    createAppCode: os.createAppCode.handler((call) => createAppCode(file, call.input, now())),
    swapAppCode: os.swapAppCode.handler((call) => swapAppCode(file, call.input, now())),
  };
}

export type ServicesRouter = ReturnType<typeof createServicesRouter>;

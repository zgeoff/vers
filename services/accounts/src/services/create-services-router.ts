import { implement } from '@orpc/server';
import { servicesContract } from '@vers/accounts-contract';
import { checkSession } from './handlers/check-session';
import { createAppCode } from './handlers/create-app-code';
import { createPlayerToken } from './handlers/create-player-token';
import { endAppSession } from './handlers/end-app-session';
import { signYes } from './handlers/sign-yes';
import { swapAppCode } from './handlers/swap-app-code';
import type { ServiceCallDeps } from './types';

export function createServicesRouter(deps: ServiceCallDeps) {
  const file = deps.file;
  const now = deps.clock.now;
  const os = implement(servicesContract);

  return {
    readSession: os.readSession.handler((call) => checkSession(file, call.input, now())),
    readToken: os.readToken.handler((call) => createPlayerToken(deps, call.input)),
    signYes: os.signYes.handler((call) => signYes(deps, call.input)),
    createAppCode: os.createAppCode.handler((call) => createAppCode(file, call.input, now())),
    swapAppCode: os.swapAppCode.handler((call) => swapAppCode(file, call.input, now())),
    endAppSession: os.endAppSession.handler((call) => endAppSession(file, call.input)),
  };
}

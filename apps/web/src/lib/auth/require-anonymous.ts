import { loadSessionActor } from '../rpc/load-session-actor';
import { buildReturnRedirect } from './build-return-redirect';

// A browser keeps its cookie after another device has ended the session, so the accounts service
// says whether anybody is still signed in.
export async function requireAnonymous(returnTo?: string): Promise<void> {
  const session = await loadSessionActor();

  if (session.kind === 'actor') {
    throw buildReturnRedirect(returnTo, '/');
  }
}

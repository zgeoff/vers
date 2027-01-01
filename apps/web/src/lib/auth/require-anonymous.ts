import { match } from 'ts-pattern';
import { loadSessionActor } from '../rpc/load-session-actor';
import { buildReturnRedirect } from './build-return-redirect';

// Lets a signed-out visitor through, and sends a signed-in one to the return address, which comes
// unchecked from a form or a URL. A browser keeps its cookie after another device has ended the
// session, so the accounts service says whether anybody is still signed in.
export async function requireAnonymous(returnTo?: unknown): Promise<void> {
  const session = await loadSessionActor();

  const address = typeof returnTo === 'string' ? returnTo : undefined;

  match(session)
    .with({ kind: 'actor' }, () => {
      throw buildReturnRedirect(address, '/');
    })
    .with({ kind: 'signed-out' }, { kind: 'superseded' }, () => {})
    .exhaustive();
}

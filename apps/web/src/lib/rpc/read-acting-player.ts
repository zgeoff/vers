import type { ActingPlayer } from '@vers/caller';
import { loadSessionActor } from './load-session-actor';
import type { ServiceLinkContext } from './types';

export async function readActingPlayer(context: ServiceLinkContext): Promise<ActingPlayer | null> {
  if (context.actingUserID === null) {
    return null;
  }

  // login and force-logout name an account that has no cookie session to name
  if (context.actingUserID !== undefined) {
    return { accountID: context.actingUserID, sessionID: null };
  }

  const outcome = await loadSessionActor();

  return outcome.kind === 'actor'
    ? { accountID: outcome.userID, sessionID: outcome.sessionID }
    : null;
}

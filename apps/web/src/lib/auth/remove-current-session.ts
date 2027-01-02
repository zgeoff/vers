import { accountsClient } from '../rpc/clients/accounts-client';
import type { AuthSessionData } from './types';

// Deletes the session that this browser is signed in with, and leaves its cookie to the caller. It
// throws when the session can't be deleted, so the player stays signed in and can try again.
export async function removeCurrentSession(session: AuthSessionData): Promise<void> {
  if (session.sessionID === undefined) {
    return;
  }

  const actingUserID = session.userID ?? null;

  await accountsClient.session.deleteSession(
    { id: session.sessionID },
    { context: { actingUserID } },
  );
}

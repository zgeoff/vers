import { accountsClient } from '../rpc/clients/accounts-client';
import { recordSignedOutSession } from './record-signed-out-session';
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

  // a call another tab sent before this sign-out can find the row gone and answer with a
  // takeover marker after this response lands; the record lets later calls tell the two apart
  await recordSignedOutSession(session.sessionID);
}

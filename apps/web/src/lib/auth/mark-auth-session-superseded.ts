import { updateAuthSession } from './update-auth-session';

export async function markAuthSessionSuperseded(sessionID: string): Promise<void> {
  // the tokens go and the marker stays: every later call from this browser, the page's and the
  // worker's alike, hears that the session was taken over, not only the first call to arrive
  await updateAuthSession({ supersededSessionID: sessionID }, { dropStoredFields: true });
}

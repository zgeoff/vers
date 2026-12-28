import { updateAuthSession } from './update-auth-session';

export async function markAuthSessionSuperseded(sessionID: string): Promise<void> {
  // every later call from this browser, the tab's and the worker's alike, hears of the takeover;
  // the marker takes the full cookie lifetime, never the old session's time left, because a worker
  // can wake to flush long after that session would have expired
  await updateAuthSession({ supersededSessionID: sessionID }, { replace: true });
}

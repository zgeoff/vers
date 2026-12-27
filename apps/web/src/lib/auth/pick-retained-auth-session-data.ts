import type { AuthSessionData } from './types';

// what of the stored cookie a write keeps before the update lands on top: a superseded marker
// replaces the live session but keeps its expiry, and a sign-in replaces the marker
export function pickRetainedAuthSessionData(
  current: AuthSessionData,
  update: Partial<AuthSessionData>,
): AuthSessionData {
  if (update.supersededSessionID !== undefined) {
    return current.expires === undefined ? {} : { expires: current.expires };
  }

  if (update.sessionID !== undefined) {
    const { supersededSessionID: _replaced, ...live } = current;

    return live;
  }

  return current;
}

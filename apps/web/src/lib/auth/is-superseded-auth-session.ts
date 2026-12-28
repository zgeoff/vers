import type { AuthSessionData } from './types';

export function isSupersededAuthSession(session: Readonly<AuthSessionData>): boolean {
  return session.sessionID === undefined && session.supersededSessionID !== undefined;
}

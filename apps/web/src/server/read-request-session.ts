import { getIronSession, webCookies } from 'iron-session';
import type { SessionOptions } from 'iron-session';
import { parseAuthSessionData } from '../lib/auth/parse-auth-session-data';
import type { AuthSessionData } from '../lib/auth/types';

export async function readRequestSession(
  request: Request,
  config: Readonly<SessionOptions>,
): Promise<AuthSessionData> {
  // the jar only reads here: no session is saved, so nothing lands on the throwaway headers
  const session = await getIronSession(webCookies(request, new Headers()), config);

  return parseAuthSessionData(session);
}

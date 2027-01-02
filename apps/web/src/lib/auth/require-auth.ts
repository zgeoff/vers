import { getRequestHeader, getRequestUrl } from '@tanstack/react-start/server';
import { getLoginPathForRequest } from './get-login-path-for-request';
import { readAuthSession } from './read-auth-session';
import { runLogout } from './run-logout';

// Answers nothing, because a page's loader sends the answer to the browser, and a script there must
// never read the session's tokens.
export async function requireAuth(): Promise<void> {
  const session = await readAuthSession();

  if (
    session.sessionID === undefined ||
    session.accessToken === undefined ||
    session.refreshToken === undefined
  ) {
    await runLogout({
      redirectTo: getLoginPathForRequest(getRequestUrl(), getRequestHeader('referer')),
    });
  }
}

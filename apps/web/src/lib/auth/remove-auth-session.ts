import { deleteCookie } from '@tanstack/react-start/server';
import { getIronSession } from 'iron-session';
import { NEW_SIGN_IN_COOKIE } from '../../play/constants';
import { createSessionCookieJar } from './create-session-cookie-jar';
import {
  AUTH_SESSION_DEFAULT_TTL_SECONDS,
  readAuthSessionConfig,
} from './read-auth-session-config';

export async function removeAuthSession(): Promise<void> {
  const session = await getIronSession(
    createSessionCookieJar(),
    readAuthSessionConfig(AUTH_SESSION_DEFAULT_TTL_SECONDS),
  );

  session.destroy();

  // a game page that never opened in this session has no account to open now
  deleteCookie(NEW_SIGN_IN_COOKIE, { path: '/play' });
}

import { setCookie } from '@tanstack/react-start/server';
import { getIronSession } from 'iron-session';
import { NEW_SIGN_IN_COOKIE } from '../../play/constants';
import { createSessionCookieJar } from './create-session-cookie-jar';
import { parseAuthSessionData } from './parse-auth-session-data';
import {
  AUTH_SESSION_DEFAULT_TTL_SECONDS,
  readAuthSessionConfig,
} from './read-auth-session-config';
import type { AuthSessionData } from './types';
import { writeSessionData } from './write-session-data';

interface UpdateAuthSessionOptions {
  readonly expiresAt?: Date;

  // write only the update's fields, keeping nothing stored, the expiry included
  readonly replace?: boolean;
}

export async function updateAuthSession(
  update: Partial<AuthSessionData>,
  opts?: UpdateAuthSessionOptions,
): Promise<AuthSessionData> {
  const session = await getIronSession<AuthSessionData>(
    createSessionCookieJar(),
    readAuthSessionConfig(AUTH_SESSION_DEFAULT_TTL_SECONDS),
  );

  const stored = parseAuthSessionData(session);

  // a sign-in starts a new session, which inherits nothing from the one before it: neither its
  // expiry nor the marker a takeover left in its place
  const isNewSession = update.sessionID !== undefined && update.sessionID !== stored.sessionID;
  const kept: AuthSessionData = isNewSession || opts?.replace === true ? {} : stored;
  const expires = opts?.expiresAt?.toISOString() ?? kept.expires;

  const data: AuthSessionData = {
    ...kept,
    ...update,
    ...(expires !== undefined && { expires }),
  };

  // measured to the stored expiry, never a fresh window from now: an unrelated field update later
  // in the session's life must not extend how long the cookie stays valid
  const ttl =
    expires === undefined
      ? AUTH_SESSION_DEFAULT_TTL_SECONDS
      : Math.floor((new Date(expires).getTime() - Date.now()) / 1000);

  // iron-session reads a ttl of 0 as a seal that never expires, so an expired session is
  // destroyed rather than saved
  if (ttl <= 0) {
    session.destroy();

    return {};
  }

  await writeSessionData(session, data, readAuthSessionConfig(ttl));

  if (isNewSession) {
    // the game's page reads it in a script, so that its next load opens the account's game
    setCookie(NEW_SIGN_IN_COOKIE, '1', { path: '/play', sameSite: 'lax' });
  }

  return data;
}

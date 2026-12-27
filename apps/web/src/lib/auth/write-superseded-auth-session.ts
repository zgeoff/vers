import { getIronSession } from 'iron-session';
import { createSessionCookieJar } from './create-session-cookie-jar';
import {
  AUTH_SESSION_DEFAULT_TTL_SECONDS,
  readAuthSessionConfig,
} from './read-auth-session-config';
import type { AuthSessionData } from './types';
import { writeSessionData } from './write-session-data';

// the tab and the worker share this cookie, so a cleared one told only the first call of the
// takeover: a tab refetch that won the race left the worker a plain 401, and its offline work kept.
// The record reads as signed out, yet still marks every later call from this browser superseded.
export async function writeSupersededAuthSession(supersededSessionID: string): Promise<void> {
  const session = await getIronSession<AuthSessionData>(
    createSessionCookieJar(),
    readAuthSessionConfig(AUTH_SESSION_DEFAULT_TTL_SECONDS),
  );

  await writeSessionData(
    session,
    { supersededSessionID },
    readAuthSessionConfig(AUTH_SESSION_DEFAULT_TTL_SECONDS),
  );
}

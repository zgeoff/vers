import { getIronSession } from 'iron-session';
import { createSessionCookieJar } from './create-session-cookie-jar';
import { readSignedOutSessionConfig } from './read-signed-out-session-config';
import type { SignedOutSessionData } from './types';
import { writeSessionData } from './write-session-data';

export async function recordSignedOutSession(sessionID: string): Promise<void> {
  const config = readSignedOutSessionConfig();

  const session = await getIronSession<SignedOutSessionData>(createSessionCookieJar(), config);

  await writeSessionData(session, { sessionID }, config);
}

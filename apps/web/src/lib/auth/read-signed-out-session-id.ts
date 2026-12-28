import { getIronSession } from 'iron-session';
import { z } from 'zod';
import { createSessionCookieJar } from './create-session-cookie-jar';
import { readSignedOutSessionConfig } from './read-signed-out-session-config';

const signedOutSessionDataSchema = z.object({ sessionID: z.string() });

export async function readSignedOutSessionID(): Promise<string | undefined> {
  const session = await getIronSession(createSessionCookieJar(), readSignedOutSessionConfig());

  const result = signedOutSessionDataSchema.safeParse(session);

  return result.success ? result.data.sessionID : undefined;
}

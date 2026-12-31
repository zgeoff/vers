import type { SessionOptions } from 'iron-session';
import { readRequestSession } from './read-request-session';

export async function readSessionID(
  request: Request,
  config: Readonly<SessionOptions>,
): Promise<string | null> {
  const session = await readRequestSession(request, config);

  return session.sessionID === undefined || session.sessionID === '' ? null : session.sessionID;
}

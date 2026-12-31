import { sealData } from 'iron-session';
import type { CryptoKey } from 'jose';
import { createLoadAccountsClient } from './create-load-accounts-client';
import type { CookieJar } from './types';

interface CreateLoadSessionDeps {
  readonly privateKey: CryptoKey;
  readonly sessionSecret: string;
  readonly accountsServiceURL: string;
}

const SESSION_COOKIE_NAME = 'en_session';
const SESSION_TTL_SECONDS = 60 * 60 * 24;

export async function createLoadSession(
  deps: Readonly<CreateLoadSessionDeps>,
  userID: string,
): Promise<CookieJar> {
  const client = createLoadAccountsClient(deps);

  const expiresAt = new Date(Date.now() + SESSION_TTL_SECONDS * 1000);

  const session = await client.session.createSession({
    expiresAt,
    ipAddress: '127.0.0.1',
    passwordVersion: 0,
    userID,
  });

  const tokens = await client.session.verifySession(
    { id: session.id },
    { context: { actingUserID: userID } },
  );

  const sealed = await sealData(
    {
      accessToken: tokens.accessToken,
      expires: expiresAt.toISOString(),
      refreshToken: tokens.refreshToken,
      sessionID: session.id,
      userID,
    },
    { password: deps.sessionSecret, ttl: SESSION_TTL_SECONDS },
  );

  return { header: `${SESSION_COOKIE_NAME}=${sealed}`, name: SESSION_COOKIE_NAME };
}

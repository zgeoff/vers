import { isDefinedError, safe } from '@orpc/client';
import type { UserData } from '@vers/accounts-contract';
import { readAuthSession } from '../auth/read-auth-session';
import { accountsClient } from '../rpc/clients/accounts-client';

export async function readCurrentUser(): Promise<UserData | null> {
  const session = await readAuthSession();

  if (
    session.accessToken === undefined ||
    session.sessionID === undefined ||
    session.userID === undefined
  ) {
    return null;
  }

  const [error, data] = await safe(accountsClient.user.getCurrentUser({}));

  if (error === null) {
    return data;
  }

  if (isDefinedError(error) && error.code === 'UNAUTHORIZED') {
    return null;
  }

  throw error;
}

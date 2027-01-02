import { redirect } from '@tanstack/react-router';
import { readAuthSession } from './read-auth-session';
import { removeAuthSession } from './remove-auth-session';
import { removeCurrentSession } from './remove-current-session';
import { toSafeRedirectPath } from './to-safe-redirect-path';

interface LogoutOptions {
  readonly deleteSession?: boolean;
  readonly redirectTo?: string;
}

export async function runLogout(options: LogoutOptions = {}): Promise<never> {
  const session = await readAuthSession();

  if (options.deleteSession === true) {
    await removeCurrentSession(session);
  }

  await removeAuthSession();

  throw redirect({ href: toSafeRedirectPath(options.redirectTo, '/') });
}

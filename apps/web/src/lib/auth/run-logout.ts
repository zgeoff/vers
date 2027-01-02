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
  if (options.deleteSession === true) {
    const session = await readAuthSession();

    await removeCurrentSession(session);
  }

  await removeAuthSession();

  throw redirect({ href: toSafeRedirectPath(options.redirectTo, '/') });
}

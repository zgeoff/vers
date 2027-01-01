import { redirect } from '@tanstack/react-router';
import { buildAuthHref } from '../../lib/auth/build-auth-href';
import { requireAnonymous } from '../../lib/auth/require-anonymous';

export interface ResetPasswordAccess {
  readonly email: string;
  readonly resetToken: string;
}

export async function requireResetPasswordAccess(
  search: Readonly<Record<string, unknown>>,
): Promise<ResetPasswordAccess> {
  const returnTo = search['redirect'];

  await requireAnonymous(returnTo);

  const email = search['email'];
  const resetToken = search['token'];

  if (typeof email !== 'string' || typeof resetToken !== 'string') {
    throw redirect({
      href: buildAuthHref('/login', {
        redirect: typeof returnTo === 'string' ? returnTo : undefined,
      }),
    });
  }

  return { email, resetToken };
}

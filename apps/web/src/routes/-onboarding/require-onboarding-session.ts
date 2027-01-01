import { redirect } from '@tanstack/react-router';
import type { SignupReason } from '../-signup/signup-search-schema';
import { buildAuthHref } from '../../lib/auth/build-auth-href';
import { readVerifySession } from '../../lib/auth/read-verify-session';
import { requireAnonymous } from '../../lib/auth/require-anonymous';
import { VERIFY_SESSION_KEYS } from '../../lib/auth/verify-session-keys';

export interface OnboardingSession {
  readonly email: string;
}

export interface RequireOnboardingSessionOptions {
  readonly missingSessionReason?: SignupReason;
  readonly redirectTo?: string | undefined;
}

export async function requireOnboardingSession(
  options?: Readonly<RequireOnboardingSessionOptions>,
): Promise<OnboardingSession> {
  await requireAnonymous(options?.redirectTo);

  const verifySession = await readVerifySession();

  const email = verifySession[VERIFY_SESSION_KEYS.onboarding.email];

  if (email === undefined) {
    throw redirect({
      href: buildAuthHref('/signup', {
        reason: options?.missingSessionReason,
        redirect: options?.redirectTo,
      }),
    });
  }

  return { email };
}

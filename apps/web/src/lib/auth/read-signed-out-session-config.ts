import type { SessionOptions } from 'iron-session';
import { handleUnsealError } from './handle-unseal-error';
import { AUTH_SESSION_DEFAULT_TTL_SECONDS } from './read-auth-session-config';
import { readSessionSecret } from './read-session-secret';

export function readSignedOutSessionConfig(): SessionOptions {
  const domain = process.env['COOKIE_DOMAIN'];

  return {
    // a cookie of its own, apart from en_session: a late response from a call sent before the
    // sign-out rewrites en_session, and this record has to outlive that write
    cookieName: 'en_signed_out',
    cookieOptions: {
      ...(domain !== undefined && { domain }),
      httpOnly: true,
      path: '/',
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
    },
    onUnsealError: handleUnsealError,
    password: readSessionSecret(),
    ttl: AUTH_SESSION_DEFAULT_TTL_SECONDS,
  };
}

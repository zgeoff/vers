import { expect, test } from 'bun:test';
import { withRequestContext } from '../../test-utils/with-request-context';
import { markAuthSessionSuperseded } from './mark-auth-session-superseded';

test('it keeps the marker for the full cookie lifetime when the taken-over session was about to expire', async () => {
  const outcome = await withRequestContext(
    {
      cookies: {
        en_session: {
          accessToken: 'access-1',
          expires: new Date(Date.now() + 65_000).toISOString(),
          refreshToken: 'refresh-1',
          sessionID: 'session-taken-over',
        },
      },
    },
    () => markAuthSessionSuperseded('session-taken-over'),
  );

  expect(outcome.cookies['en_session']).toStrictEqual({
    supersededSessionID: 'session-taken-over',
  });

  // the 30-day lifetime, which iron-session sets 60 seconds short of the seal's ttl
  expect(outcome.setCookies.get('en_session')?.options?.maxAge).toBe(60 * 60 * 24 * 30 - 60);
});

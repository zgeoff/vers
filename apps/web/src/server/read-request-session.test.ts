import { expect, test } from 'bun:test';
import { createInMemoryLogs } from '@vers/test-utils/bun';
import {
  AUTH_SESSION_DEFAULT_TTL_SECONDS,
  readAuthSessionConfig,
} from '../lib/auth/read-auth-session-config';
import { sealSessionCookie } from '../test-utils/seal-session-cookie';
import { readRequestSession } from './read-request-session';

test('it reads the session out of a sealed session cookie', async () => {
  const sealed = await sealSessionCookie({ sessionID: 'sess-1', userID: 'user-1' });

  const request = new Request('https://example.test/api/accounts/readToken', {
    headers: { cookie: `en_session=${sealed}` },
  });

  await expect(
    readRequestSession(request, readAuthSessionConfig(AUTH_SESSION_DEFAULT_TTL_SECONDS)),
  ).resolves.toStrictEqual({ sessionID: 'sess-1', userID: 'user-1' });
});

test('it reads an empty session when the request carries no session cookie', async () => {
  const request = new Request('https://example.test/api/accounts/readToken');

  await expect(
    readRequestSession(request, readAuthSessionConfig(AUTH_SESSION_DEFAULT_TTL_SECONDS)),
  ).resolves.toStrictEqual({});
});

test('it reads an empty session from a cookie not sealed with the session secret', async () => {
  const request = new Request('https://example.test/api/accounts/readToken', {
    headers: { cookie: 'en_session=forged-value' },
  });

  await expect(
    readRequestSession(request, readAuthSessionConfig(AUTH_SESSION_DEFAULT_TTL_SECONDS)),
  ).resolves.toStrictEqual({});
});

test('it warns that a forged session cookie was rejected as invalid', async () => {
  const logs = createInMemoryLogs({ lowestLevel: 'warning' });

  const request = new Request('https://example.test/api/accounts/readToken', {
    headers: { cookie: 'en_session=forged-value' },
  });

  await readRequestSession(request, readAuthSessionConfig(AUTH_SESSION_DEFAULT_TTL_SECONDS));

  expect(logs.records).toMatchObject([
    {
      level: 'warning',
      properties: { error: expect.any(Error), reason: 'invalid' },
      rawMessage: 'session cookie rejected',
    },
  ]);
});

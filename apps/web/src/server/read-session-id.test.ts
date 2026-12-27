import { expect, test } from 'bun:test';
import { createInMemoryLogs } from '@vers/test-utils/bun';
import {
  AUTH_SESSION_DEFAULT_TTL_SECONDS,
  readAuthSessionConfig,
} from '../lib/auth/read-auth-session-config';
import { sealSessionCookie } from '../test-utils/seal-session-cookie';
import { readSessionID } from './read-session-id';

test('it reads the session id out of a sealed session cookie', async () => {
  const sealed = await sealSessionCookie({ sessionID: 'sess-1', userID: 'user-1' });

  const request = new Request('https://example.test/api/rpc/user/getCurrentUser', {
    headers: { cookie: `en_session=${sealed}` },
  });

  await expect(
    readSessionID(request, readAuthSessionConfig(AUTH_SESSION_DEFAULT_TTL_SECONDS)),
  ).resolves.toBe('sess-1');
});

test('it reads the superseded session id out of a cookie that holds the superseded marker', async () => {
  const sealed = await sealSessionCookie({ supersededSessionID: 'sess-evicted' });

  const request = new Request('https://example.test/api/rpc/activity/trackActivityProgress', {
    headers: { cookie: `en_session=${sealed}` },
  });

  await expect(
    readSessionID(request, readAuthSessionConfig(AUTH_SESSION_DEFAULT_TTL_SECONDS)),
  ).resolves.toBe('sess-evicted');
});

test('it misses when the request carries no session cookie', async () => {
  const request = new Request('https://example.test/api/rpc/user/getCurrentUser');

  await expect(
    readSessionID(request, readAuthSessionConfig(AUTH_SESSION_DEFAULT_TTL_SECONDS)),
  ).resolves.toBeNull();
});

test('it misses when the session cookie is not sealed with the session secret', async () => {
  const request = new Request('https://example.test/api/rpc/user/getCurrentUser', {
    headers: { cookie: 'en_session=forged-value' },
  });

  await expect(
    readSessionID(request, readAuthSessionConfig(AUTH_SESSION_DEFAULT_TTL_SECONDS)),
  ).resolves.toBeNull();
});

test('it warns that a forged session cookie was rejected as invalid', async () => {
  const logs = createInMemoryLogs({ lowestLevel: 'warning' });

  const request = new Request('https://example.test/api/rpc/user/getCurrentUser', {
    headers: { cookie: 'en_session=forged-value' },
  });

  await readSessionID(request, readAuthSessionConfig(AUTH_SESSION_DEFAULT_TTL_SECONDS));

  expect(logs.records).toMatchObject([
    {
      level: 'warning',
      properties: { error: expect.any(Error), reason: 'invalid' },
      rawMessage: 'session cookie rejected',
    },
  ]);
});

test('it misses when a sealed cookie carries no signed-in session', async () => {
  const sealed = await sealSessionCookie({});

  const request = new Request('https://example.test/api/rpc/user/getCurrentUser', {
    headers: { cookie: `en_session=${sealed}` },
  });

  await expect(
    readSessionID(request, readAuthSessionConfig(AUTH_SESSION_DEFAULT_TTL_SECONDS)),
  ).resolves.toBeNull();
});

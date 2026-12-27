import { expect, test } from 'bun:test';
import { pickRetainedAuthSessionData } from './pick-retained-auth-session-data';

test.each([
  {
    current: {
      accessToken: 'access-1',
      expires: '2027-01-01T00:00:00.000Z',
      refreshToken: 'refresh-1',
      sessionID: 'session-1',
      userID: 'user-1',
    },
    expected: { expires: '2027-01-01T00:00:00.000Z' },
    name: 'drops the live session and keeps its expiry for a superseded marker',
    update: { supersededSessionID: 'session-1' },
  },
  {
    current: { accessToken: 'access-1', sessionID: 'session-1' },
    expected: {},
    name: 'keeps nothing for a superseded marker over a session with no stored expiry',
    update: { supersededSessionID: 'session-1' },
  },
  {
    current: { expires: '2027-01-01T00:00:00.000Z', supersededSessionID: 'session-0' },
    expected: { expires: '2027-01-01T00:00:00.000Z' },
    name: 'drops the superseded marker for a sign-in',
    update: { accessToken: 'access-2', sessionID: 'session-2' },
  },
  {
    current: { accessToken: 'access-1', refreshToken: 'refresh-1', sessionID: 'session-1' },
    expected: { accessToken: 'access-1', refreshToken: 'refresh-1', sessionID: 'session-1' },
    name: 'keeps the whole live session for a token refresh',
    update: { accessToken: 'access-2', refreshToken: 'refresh-2' },
  },
])('it $name', (row) => {
  expect(pickRetainedAuthSessionData(row.current, row.update)).toStrictEqual(row.expected);
});

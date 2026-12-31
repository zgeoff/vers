import { expect, test } from 'bun:test';
import { createMockSession } from './create-mock-session';

test('it builds a default session row', () => {
  const row = createMockSession();

  expect(row).toStrictEqual({
    createdAt: expect.toBeDate(),
    expiresAt: expect.toBeDate(),
    id: expect.toBeString(),
    ipAddress: expect.toBeString(),
    previousRefreshToken: null,
    refreshToken: null,
    rotationGraceUntil: null,
    updatedAt: expect.toBeDate(),
    userID: expect.toBeString(),
    verified: false,
  });
});

test('it applies overrides on top of the defaults', () => {
  const row = createMockSession({ userID: 'user_1', verified: true });

  expect(row).toStrictEqual({
    createdAt: expect.toBeDate(),
    expiresAt: expect.toBeDate(),
    id: expect.toBeString(),
    ipAddress: expect.toBeString(),
    previousRefreshToken: null,
    refreshToken: expect.toBeString(),
    rotationGraceUntil: null,
    updatedAt: expect.toBeDate(),
    userID: 'user_1',
    verified: true,
  });
});

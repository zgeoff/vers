import { faker } from '@faker-js/faker';
import { createId } from '@paralleldrive/cuid2';
import type { StoredSession } from '../../../test-utils/types';

export function createMockSession(overrides: Partial<StoredSession> = {}): StoredSession {
  const now = new Date();

  return {
    createdAt: now,
    expiresAt: new Date(now.getTime() + 24 * 60 * 60 * 1000),
    id: createId(),
    ipAddress: faker.internet.ip(),
    previousRefreshToken: null,
    refreshToken: overrides.verified === true ? createId() : null,
    rotationGraceUntil: null,
    updatedAt: now,
    userID: createId(),
    verified: false,
    ...overrides,
  };
}

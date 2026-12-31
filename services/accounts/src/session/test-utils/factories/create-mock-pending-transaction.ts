import { faker } from '@faker-js/faker';
import { createId } from '@paralleldrive/cuid2';
import type { StoredPendingTransaction } from '../../../test-utils/types';

export function createMockPendingTransaction(
  overrides: Partial<StoredPendingTransaction> = {},
): StoredPendingTransaction {
  const now = new Date();

  return {
    action: 'TwoFactorAuth',
    attempts: 0,
    createdAt: now,
    expiresAt: new Date(now.getTime() + 5 * 60 * 1000),
    id: createId(),
    ipAddress: faker.internet.ip(),
    sessionID: null,
    target: faker.internet.email(),
    ...overrides,
  };
}

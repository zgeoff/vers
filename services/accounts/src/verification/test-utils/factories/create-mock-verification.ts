import { faker } from '@faker-js/faker';
import { createId } from '@paralleldrive/cuid2';
import type { StoredVerification } from '../../../test-utils/types';

export function createMockVerification(
  overrides: Partial<StoredVerification> = {},
): StoredVerification {
  return {
    algorithm: 'SHA-256',
    charSet: 'ABCDEFGHJKLMNPQRSTUVWXYZ123456789',
    createdAt: new Date(),
    digits: 6,
    expiresAt: null,
    id: createId(),
    lastVerifiedAt: null,
    lastVerifiedCode: null,
    period: 30,
    secret: faker.string.alphanumeric(32),
    target: faker.internet.email(),
    type: 'onboarding',
    ...overrides,
  };
}

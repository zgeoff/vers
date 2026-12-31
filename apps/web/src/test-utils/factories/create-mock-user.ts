import { faker } from '@faker-js/faker';
import type { UserData } from '@vers/accounts-contract';

export function createMockUser(overrides: Readonly<Partial<UserData>> = {}): UserData {
  return {
    createdAt: faker.date.past(),
    email: faker.internet.email(),
    id: faker.string.uuid(),
    name: faker.person.firstName(),
    updatedAt: faker.date.recent(),
    username: faker.internet.username(),
    ...overrides,
  };
}

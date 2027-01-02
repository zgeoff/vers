import { createId } from '@paralleldrive/cuid2';
import { userCollection } from './db/user-collection';

export async function createDemoSeed(): Promise<void> {
  await userCollection.create({
    createdAt: new Date(),
    email: 'demo@vers.test',
    id: createId(),
    name: 'Demo Account',
    password: 'password123',
    updatedAt: new Date(),
    username: 'demo',
  });
}

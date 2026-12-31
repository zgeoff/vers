import { createServiceToken, resolveTestServiceKeyPair } from '@vers/service-test-utils/bun';
import { seedUser } from './seed-user';
import type { SeedUserInput } from './seed-user';
import type { StoredUser, TestFileDeps } from './types';

interface SeedViewerInput {
  readonly sessionID?: string;
  readonly user?: SeedUserInput;
}

export async function seedViewer(
  deps: TestFileDeps,
  input: SeedViewerInput = {},
): Promise<{ readonly token: string; readonly user: StoredUser }> {
  const keyPair = await resolveTestServiceKeyPair();
  const seeded = await seedUser(deps, input.user);

  const token = await createServiceToken({
    actingUserID: seeded.user.id,
    audience: 'service-accounts',
    privateKey: keyPair.privateKey,
    ...(input.sessionID !== undefined && { actingSessionID: input.sessionID }),
  });

  return { token, user: seeded.user };
}

import type { ActingPlayer } from '@vers/caller';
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
): Promise<{ readonly player: ActingPlayer; readonly user: StoredUser }> {
  const seeded = await seedUser(deps, input.user);

  const player = { accountID: seeded.user.id, sessionID: input.sessionID ?? null };

  return { player, user: seeded.user };
}

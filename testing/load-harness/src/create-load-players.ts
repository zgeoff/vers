import { createId } from '@paralleldrive/cuid2';
import { USERNAME_MAX_LENGTH } from '@vers/accounts-contract';
import { createLoadAccountsClient } from './create-load-accounts-client';
import type { LoadPlayer, LoadStack, PlayerProfile } from './types';

// one at a time: each sign-up hashes a password in 64 MB, and the service has 256 MB
export async function createLoadPlayers(
  stack: Readonly<LoadStack>,
  profiles: ReadonlyArray<PlayerProfile>,
  runID: string,
): Promise<Array<LoadPlayer>> {
  const client = createLoadAccountsClient(stack);
  const players: Array<LoadPlayer> = [];

  for (const profile of profiles) {
    const user = await client.user.createUser({
      email: `load-${runID}-${profile.index}@load.invalid`,
      name: `Load ${profile.index}`,
      password: 'load-player-password',
      username: createId().slice(0, USERNAME_MAX_LENGTH),
    });

    players.push({ ...profile, userID: user.id });
  }

  return players;
}

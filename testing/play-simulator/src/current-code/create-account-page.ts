import { isDefinedError, safe } from '@orpc/client';
import type { AvatarContract } from '@vers/contract-avatar';
import type { DB } from '@vers/db';
import { parseQAUser } from '@vers/qa-account';
import { applyQAReset } from '@vers/qa-account/apply-qa-reset';
import { buildRPCTestClient } from '@vers/test-utils';
import type { Kysely } from 'kysely';
import invariant from 'tiny-invariant';
import type { Character, CharacterAnswer } from '../types';

interface AccountPageOptions {
  readonly characterIDs: Readonly<Record<Character, string>>;
  readonly db: Kysely<DB>;
  readonly sendToServer: (request: Request) => Promise<Response>;
  readonly token: string;
  readonly userID: string;
}

export interface AccountPage {
  readonly removeCharacter: (character: Character) => Promise<void>;
  readonly resetAccount: () => Promise<void>;
  readonly selectCharacter: (character: Character) => Promise<CharacterAnswer>;
}

// The pages outside the game itself, where a player picks, deletes and resets characters.
export function createAccountPage(options: AccountPageOptions): AccountPage {
  const client = buildRPCTestClient<AvatarContract>(
    { handle: options.sendToServer },
    { token: options.token },
  );

  return {
    removeCharacter: async (character) => {
      await client.deleteAvatar({ id: options.characterIDs[character] });
    },
    resetAccount: async () => {
      const parsed = parseQAUser(`sim${options.userID.replaceAll(/[^a-z]/gu, '').slice(0, 9)}`);

      invariant(parsed.kind === 'parsed', 'a short name in lowercase letters is a valid one');

      // a reset serves test accounts only, which it knows by their address
      await options.db
        .updateTable('users')
        .set({ email: parsed.user.email })
        .where('id', '=', options.userID)
        .execute();

      await applyQAReset(options.db, { all: false, user: parsed.user });
    },
    selectCharacter: async (character) => {
      const [error] = await safe(client.selectAvatar({ id: options.characterIDs[character] }));

      if (error === null) {
        return { kind: 'chosen' };
      }

      if (!isDefinedError(error) || error.code !== 'CONFLICT') {
        throw error;
      }

      return {
        kind: 'refused',
        playing: error.data.owningAvatarID === options.characterIDs.main ? 'main' : 'spare',
      };
    },
  };
}

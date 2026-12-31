import { isDefinedError, safe } from '@orpc/client';
import type { AvatarContract } from '@vers/contract-avatar';
import type { DB } from '@vers/db';
import { applyQAReset } from '@vers/qa-account/apply-qa-reset';
import { buildRPCTestClient } from '@vers/test-utils';
import type { Kysely } from 'kysely';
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
      await applyQAReset(options.db, { all: false, userID: options.userID });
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

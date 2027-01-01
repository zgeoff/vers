import type { AccountID } from '@vers/ledger-contract';
import type { CreateAvatarInput, PlayerCalls } from '../types';

// the caller checks that the account is a test account
export interface TestAccounts {
  readonly createAvatar: (
    input: TestAvatarInput,
  ) => Promise<Awaited<ReturnType<PlayerCalls['createAvatar']>>>;
  readonly reset: (input: ResetAccountInput) => Promise<{ readonly avatars: number }>;
}

interface TestAvatarInput extends Omit<CreateAvatarInput, 'requestID'> {
  readonly accountID: AccountID;
}

export interface ResetAccountInput {
  readonly accountID: AccountID;

  // whether a new avatar of the same name and way takes the place of each old one
  readonly keepsAvatars: boolean;
}

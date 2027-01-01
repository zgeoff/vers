import { nameSchema } from '@vers/ledger-contract';
import { z } from 'zod';
import { screenCalls } from '../players/screen-calls';

const accountID = nameSchema;

// these calls change any account they name, so the web app checks first that it is a test account
export const testAccountCalls = {
  createTestAvatar: {
    input: screenCalls.createAvatar.input.omit({ requestID: true }).extend({ accountID }),
    output: screenCalls.createAvatar.output,
  },
  resetTestAccount: {
    input: z.strictObject({ accountID, keepsAvatars: z.boolean() }),
    output: z.strictObject({ avatars: z.int().nonnegative() }),
  },
};

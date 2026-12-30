import { emailContract } from './email/email-contract';
import { sessionContract } from './session/session-contract';
import { userContract } from './user/user-contract';
import { verificationContract } from './verification/verification-contract';

export const accountsContract = {
  email: emailContract,
  session: sessionContract,
  user: userContract,
  verification: verificationContract,
};

export type AccountsContract = typeof accountsContract;

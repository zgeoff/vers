import type { Unknown } from '@vers/caller';
import type { testAccountCalls } from '@vers/game-contract/test-account-calls';
import type * as z from 'zod';

export type QARequestRefusal =
  | 'disabled'
  | 'malformed'
  | 'not-qa-user'
  | 'unauthorized'
  | 'unknown-procedure';

type Calls = typeof testAccountCalls;

export type GameQACall = keyof Calls;

export interface TestAccountsPort {
  readonly createAvatar: (
    input: z.output<Calls['createTestAvatar']['input']>,
  ) => Promise<Unknown | z.output<Calls['createTestAvatar']['output']>>;
  readonly reset: (
    input: z.output<Calls['resetTestAccount']['input']>,
  ) => Promise<Unknown | z.output<Calls['resetTestAccount']['output']>>;
}

import { implement } from '@orpc/server';
import { emailContract } from '@vers/accounts-contract';
import type { MockContext } from '../resolve-session-context';

export const os = implement(emailContract).$context<MockContext>();

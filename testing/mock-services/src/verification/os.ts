import { implement } from '@orpc/server';
import { verificationContract } from '@vers/accounts-contract';
import type { MockContext } from '../resolve-session-context';

export const os = implement(verificationContract).$context<MockContext>();

import { implement } from '@orpc/server';
import { sessionContract } from '@vers/accounts-contract';
import type { MockContext } from '../resolve-session-context';

export const os = implement(sessionContract).$context<MockContext>();

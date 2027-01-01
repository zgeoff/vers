import { env } from '../../../server/env';
import { startTestAccounts } from '../../../start-test-accounts';

export const testAccountsClient = startTestAccounts(env);

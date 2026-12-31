import { env } from '../../../server/env';
import { startPlayerAccounts } from '../../../start-player-accounts';

export const playerAccountsClient = startPlayerAccounts(env);

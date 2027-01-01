import { env } from '../../../server/env';
import { startPlayerAccounts } from '../../../start-player-accounts';
import { SERVICE_URLS } from '../service-urls';

export const playerAccountsClient = startPlayerAccounts(SERVICE_URLS.accounts, env.SIGNING_KEY);

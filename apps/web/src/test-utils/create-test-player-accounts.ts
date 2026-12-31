import * as jose from 'jose';
import invariant from 'tiny-invariant';
import type { PlayerAccounts } from '../account-calls/types';
import { SERVICE_URLS } from '../lib/rpc/service-urls';
import { startPlayerAccounts } from '../start-player-accounts';

// the real client, whose calls the test network answers
export async function createTestPlayerAccounts(): Promise<PlayerAccounts> {
  const pair = await jose.generateKeyPair('Ed25519', { extractable: true });
  const signingKey = await jose.exportPKCS8(pair.privateKey);

  const accounts = startPlayerAccounts({
    ACCOUNTS_SERVICE_URL: SERVICE_URLS.accounts,
    SIGNING_KEY: signingKey,
  });

  invariant(accounts !== null, 'the client starts when it has a signing key');

  return accounts;
}

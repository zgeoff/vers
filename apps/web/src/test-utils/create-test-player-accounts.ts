import * as jose from 'jose';
import { SERVICE_URLS } from '../lib/rpc/service-urls';
import { startPlayerAccounts } from '../start-player-accounts';
import type { PlayerAccounts } from '../start-player-accounts';

// the real client, whose calls the test network answers
export async function createTestPlayerAccounts(): Promise<PlayerAccounts> {
  const pair = await jose.generateKeyPair('Ed25519', { extractable: true });
  const signingKey = await jose.exportPKCS8(pair.privateKey);

  return startPlayerAccounts(SERVICE_URLS.accounts, signingKey);
}

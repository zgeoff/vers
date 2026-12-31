import { expect, test } from 'bun:test';
import { startPlayerAccounts } from './start-player-accounts';

test('it starts no client without a signing key', () => {
  const accounts = startPlayerAccounts({ ACCOUNTS_SERVICE_URL: 'http://localhost:3002' });

  expect(accounts).toBeNull();
});

test('it refuses to start with a signing key and no accounts address', () => {
  expect(() => startPlayerAccounts({ SIGNING_KEY: 'key' })).toThrow('ACCOUNTS_SERVICE_URL');
});

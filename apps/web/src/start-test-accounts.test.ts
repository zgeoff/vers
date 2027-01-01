import { expect, test } from 'bun:test';
import { startTestAccounts } from './start-test-accounts';

test('it starts no client without a signing key', () => {
  expect(startTestAccounts({ GAME_URL: 'http://localhost:3020' })).toBeNull();
});

test('it starts no client without the address of the game', () => {
  expect(startTestAccounts({ SIGNING_KEY: 'key' })).toBeNull();
});
